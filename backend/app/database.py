from datetime import datetime, timezone
from sqlalchemy import (
    create_engine,
    Column,
    Integer,
    String,
    Text,
    DateTime,
    ForeignKey,
    Float,
    Boolean,
    JSON,
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from app.config import DB_PATH

SQLALCHEMY_DATABASE_URL = f"sqlite:///{DB_PATH}"

engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(String(100), default="Security Engineer")
    password_hash = Column(String(512), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    projects = relationship("Project", back_populates="owner", cascade="all, delete-orphan")


class Project(Base):
    __tablename__ = "projects"

    id = Column(Integer, primary_key=True, index=True)
    owner_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    name = Column(String(255), nullable=False)
    description = Column(Text, default="")
    language = Column(String(64), default="Mixed")
    storage_path = Column(String(512), nullable=False)
    security_score = Column(Float, default=100.0)
    file_count = Column(Integer, default=0)
    total_lines = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    owner = relationship("User", back_populates="projects")
    scans = relationship("ScanRecord", back_populates="project", cascade="all, delete-orphan")
    sboms = relationship("SbomRecord", back_populates="project", cascade="all, delete-orphan")


class ScanRecord(Base):
    __tablename__ = "scan_records"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    scan_type = Column(String(50), nullable=False)  # code, dependency, url, debug
    target = Column(String(512), nullable=False)
    status = Column(String(50), default="completed")  # completed, failed, partial
    security_score = Column(Float, default=100.0)
    critical_count = Column(Integer, default=0)
    high_count = Column(Integer, default=0)
    medium_count = Column(Integer, default=0)
    low_count = Column(Integer, default=0)
    summary = Column(Text, default="")
    details = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    project = relationship("Project", back_populates="scans")
    findings = relationship("Finding", back_populates="scan", cascade="all, delete-orphan")


class Finding(Base):
    __tablename__ = "findings"

    id = Column(Integer, primary_key=True, index=True)
    scan_id = Column(Integer, ForeignKey("scan_records.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    category = Column(String(100), nullable=False)  # SAST, Secret, Dependency, Header, SSL, Bug
    severity = Column(String(20), nullable=False)  # Critical, High, Medium, Low
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    file_path = Column(String(512), default="")
    line_number = Column(Integer, default=0)
    code_snippet = Column(Text, default="")
    cwe_id = Column(String(32), default="")
    remediation = Column(Text, default="")
    fixed = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    scan = relationship("ScanRecord", back_populates="findings")


class SbomRecord(Base):
    __tablename__ = "sbom_records"

    id = Column(Integer, primary_key=True, index=True)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=False)
    format_name = Column(String(64), default="CycloneDX")
    spec_version = Column(String(32), default="1.5")
    component_count = Column(Integer, default=0)
    document = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    project = relationship("Project", back_populates="sboms")


class ChatHistory(Base):
    __tablename__ = "chat_history"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    project_id = Column(Integer, ForeignKey("projects.id"), nullable=True)
    role = Column(String(20), nullable=False)  # user, assistant
    content = Column(Text, nullable=False)
    engine = Column(String(100), default="")
    created_at = Column(DateTime(timezone=True), default=utcnow)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    Base.metadata.create_all(bind=engine)
