export type Severity = "Critical" | "High" | "Medium" | "Low" | "Safe";

export type NavTab =
  | "dashboard"
  | "assistant"
  | "projects"
  | "analysis"
  | "debugger"
  | "dependencies"
  | "url-scanner"
  | "sbom"
  | "reports";

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
}

export interface ProjectSummary {
  id: number;
  name: string;
  description: string;
  language: string;
  security_score: number;
  file_count: number;
  total_lines: number;
  open_findings: number;
  last_scan_at: string | null;
  created_at: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  type: "directory" | "file";
  size?: number;
  children?: FileTreeNode[];
}

export interface Finding {
  id?: number;
  category: string;
  severity: Severity;
  title: string;
  description: string;
  file_path: string;
  line_number: number;
  code_snippet: string;
  cwe_id: string;
  remediation: string;
  fixed?: boolean;
}

export interface ScannedFileSummary {
  file_path: string;
  lines: number;
  issues: number;
}

export interface DebugIssue {
  line: number;
  severity: Severity;
  type: string;
  title: string;
  root_cause: string;
  fix_summary: string;
}

export interface DebugResult {
  language: string;
  issue_count: number;
  issues: DebugIssue[];
  original_code: string;
  corrected_code: string;
  has_changes: boolean;
  diff: string[];
  explanation: string;
}

export interface DependencyPackage {
  name: string;
  version: string;
  ecosystem: string;
  source_file: string;
  latest_known: string;
  outdated: boolean;
  highest_severity: Severity;
  vulnerabilities: Array<{
    id: string;
    severity: Severity;
    summary: string;
    fixed_in: string;
  }>;
}

export interface DependencyGraphNode {
  id: string;
  label: string;
  name?: string;
  version?: string;
  type: "root" | "package";
  ecosystem: string;
  severity: Severity;
  vuln_count?: number;
  outdated?: boolean;
}

export interface DependencyScanResult {
  scan_id: number | null;
  packages: DependencyPackage[];
  findings?: Finding[];
  severity_counts: Record<"Critical" | "High" | "Medium" | "Low", number>;
  security_score: number;
  data_source: string;
  graph: {
    nodes: DependencyGraphNode[];
    edges: Array<{ source: string; target: string }>;
  };
}

export interface UrlScanResult {
  scan_id?: number;
  url: string;
  hostname?: string;
  status: "completed" | "failed";
  reachable: boolean;
  http_status: number | null;
  error: string | null;
  dns_ips?: string[];
  ssl?: {
    enabled?: boolean;
    valid?: boolean;
    tls_version?: string;
    expires?: string;
    error?: string;
  };
  headers?: Array<{
    header: string;
    present: boolean;
    value: string;
    severity: Severity;
  }>;
  checks: Array<{
    name: string;
    status: "pass" | "warn" | "fail";
    detail: string;
  }>;
  findings: Finding[];
  severity_counts: Record<"Critical" | "High" | "Medium" | "Low", number>;
  security_score: number;
}

export interface SbomResult {
  sbom_id: number | null;
  project_id?: number;
  format?: string;
  spec_version?: string;
  component_count?: number;
  created_at?: string;
  document: {
    bomFormat: string;
    specVersion: string;
    serialNumber: string;
    version: number;
    metadata: {
      timestamp: string;
      component: { name: string; version: string; "bom-ref": string };
    };
    components: Array<{
      type: string;
      "bom-ref": string;
      name: string;
      version: string;
      purl: string;
      properties?: Array<{ name: string; value: string }>;
    }>;
    dependencies: Array<{ ref: string; dependsOn: string[] }>;
  } | null;
}

export interface DashboardStats {
  kpis: {
    total_projects: number;
    total_scans: number;
    total_findings: number;
    sbom_count: number;
    overall_security_score: number;
  };
  severity_distribution: Record<"Critical" | "High" | "Medium" | "Low", number>;
  project_scores: Array<{
    id: number;
    name: string;
    language: string;
    score: number;
    file_count: number;
  }>;
  scan_trend: Array<{
    id: number;
    label: string;
    score: number;
    issues: number;
    type: string;
    created_at: string;
  }>;
  activity_feed: Array<{
    id: number;
    scan_type: string;
    target: string;
    status: string;
    score: number;
    summary: string;
    created_at: string;
  }>;
  recommendations: Array<{
    priority: Severity;
    title: string;
    action: string;
  }>;
}

export interface ReportSummary {
  id: number;
  project_id: number | null;
  scan_type: string;
  target: string;
  status: string;
  security_score: number;
  critical_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  summary: string;
  created_at: string;
}

export interface ReportDetail extends ReportSummary {
  severity_counts: Record<"Critical" | "High" | "Medium" | "Low", number>;
  findings: Finding[];
}

export interface ChatMessage {
  id: string | number;
  role: "user" | "assistant";
  content: string;
  engine?: string;
  sources?: string[];
  streaming?: boolean;
}
