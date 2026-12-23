import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  FolderPlus,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { apiRequest, uploadWithProgress } from "../../lib/api";
import { useApp } from "../../context/AppContext";
import { FileTreeNode } from "../../types";

function TreeNodeItem({
  node,
  depth,
  selectedFile,
  onSelectFile,
}: {
  node: FileTreeNode;
  depth: number;
  selectedFile: string | null;
  onSelectFile: (path: string) => void;
}) {
  const [open, setOpen] = useState(depth < 1);
  const isDir = node.type === "directory";
  const isActive = selectedFile === node.path;

  return (
    <div>
      <button
        type="button"
        onClick={() => (isDir ? setOpen((v) => !v) : onSelectFile(node.path))}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`w-full flex items-center gap-2 py-1.5 pr-2 rounded-lg text-xs font-medium transition-colors ${
          isActive
            ? "bg-sky-500/15 text-sky-600 dark:text-sky-300"
            : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-navy-800/70"
        }`}
      >
        {isDir ? (
          <>
            <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.16 }}>
              <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
            </motion.span>
            {open ? (
              <FolderOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5" />
            <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </>
        )}
        <span className="truncate">{node.name}</span>
      </button>

      <AnimatePresence initial={false}>
        {isDir && open && node.children && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            {node.children.map((child) => (
              <TreeNodeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                selectedFile={selectedFile}
                onSelectFile={onSelectFile}
              />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ProjectsView() {
  const {
    projects,
    selectedProjectId,
    setSelectedProjectId,
    refreshProjects,
    setActiveTab,
    pushToast,
  } = useApp();

  const [tree, setTree] = useState<FileTreeNode[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>("");
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // Create form
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newLang, setNewLang] = useState("Python");
  const [creating, setCreating] = useState(false);

  const loadTree = async (projectId: number) => {
    try {
      const res = await apiRequest<{ tree: FileTreeNode[] }>(`/projects/${projectId}/tree`);
      setTree(res.tree);
    } catch {
      setTree([]);
    }
  };

  useEffect(() => {
    setSelectedFile(null);
    setFileContent("");
    if (selectedProjectId) {
      loadTree(selectedProjectId);
    } else {
      setTree([]);
    }
  }, [selectedProjectId]);

  const openFile = async (path: string) => {
    if (!selectedProjectId) return;
    setSelectedFile(path);
    try {
      const res = await apiRequest<{ content: string }>(
        `/projects/${selectedProjectId}/file?path=${encodeURIComponent(path)}`
      );
      setFileContent(res.content);
    } catch (err) {
      setFileContent(err instanceof Error ? err.message : "Unable to read file");
    }
  };

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !selectedProjectId) return;
    setUploadProgress(5);
    try {
      const res = await uploadWithProgress<{ uploaded_count: number }>(
        `/projects/${selectedProjectId}/upload`,
        files,
        setUploadProgress
      );
      pushToast({
        type: "success",
        title: "Files Uploaded",
        description: `Extracted/saved ${res.uploaded_count} file(s) into project tree.`,
      });
      await refreshProjects();
      await loadTree(selectedProjectId);
    } catch (err) {
      pushToast({
        type: "error",
        title: "Upload Failed",
        description: err instanceof Error ? err.message : "Upload error",
      });
    } finally {
      setTimeout(() => setUploadProgress(null), 600);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const created = await apiRequest<{ id: number; name: string }>("/projects", {
        method: "POST",
        body: JSON.stringify({
          name: newName,
          description: newDesc,
          language: newLang,
        }),
      });
      await refreshProjects();
      setSelectedProjectId(created.id);
      setModalOpen(false);
      setNewName("");
      setNewDesc("");
      pushToast({
        type: "success",
        title: "Project Created",
        description: `${created.name} is ready for source or ZIP upload.`,
      });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Creation Failed",
        description: err instanceof Error ? err.message : "Could not create project",
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: number, name: string) => {
    try {
      await apiRequest(`/projects/${id}`, { method: "DELETE" });
      await refreshProjects();
      pushToast({ type: "info", title: "Project Deleted", description: name });
    } catch (err) {
      pushToast({
        type: "error",
        title: "Delete Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Project Management</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create software projects, upload source files or ZIP archives, and explore code trees.
          </p>
        </div>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-xs font-semibold shadow-glow-blue"
        >
          <FolderPlus className="w-4 h-4" />
          New Project
        </motion.button>
      </div>

      {/* Project Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        <AnimatePresence>
          {projects.map((p, idx) => {
            const active = p.id === selectedProjectId;
            return (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ delay: idx * 0.05 }}
                onClick={() => setSelectedProjectId(p.id)}
                className={`cursor-pointer rounded-2xl border p-5 transition-all ${
                  active
                    ? "border-sky-500 bg-sky-500/5 dark:bg-navy-800/90 shadow-glow"
                    : "border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 hover:border-sky-400/50"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-blue-500/15 text-blue-600 dark:text-sky-300">
                      {p.language}
                    </span>
                    <h3 className="text-base font-bold mt-2">{p.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(p.id, p.name);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10"
                    aria-label={`Delete ${p.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 line-clamp-2">
                  {p.description || "No description provided."}
                </p>

                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-navy-800 text-xs">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Score</span>
                    <span className="font-bold text-sky-500">{p.security_score}/100</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Files</span>
                    <span className="font-bold">{p.file_count}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Findings</span>
                    <span className="font-bold text-amber-500">{p.open_findings}</span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Upload + File Tree Explorer */}
      {selectedProjectId && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 p-4 space-y-4">
            <label className="block border-2 border-dashed border-slate-300 dark:border-navy-700 hover:border-sky-400 rounded-xl p-4 text-center cursor-pointer transition-colors">
              <UploadCloud className="w-6 h-6 text-sky-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold">Upload Source Files or .ZIP Archive</p>
              <p className="text-[11px] text-slate-400 mt-0.5">Extracts safely into project tree</p>
              <input
                type="file"
                multiple
                className="hidden"
                onChange={(e) => handleUpload(e.target.files)}
              />
            </label>

            <AnimatePresence>
              {uploadProgress !== null && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-1"
                >
                  <div className="flex justify-between text-[11px] font-semibold text-sky-500">
                    <span>Uploading &amp; indexing...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-navy-700 overflow-hidden">
                    <motion.div
                      animate={{ width: `${uploadProgress}%` }}
                      className="h-full bg-gradient-to-r from-blue-600 to-sky-400"
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Project Tree
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab("analysis")}
                  className="text-xs font-semibold text-sky-500 hover:underline"
                >
                  Scan Project →
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto space-y-0.5">
                {tree.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No files in project yet.</p>
                ) : (
                  tree.map((node) => (
                    <TreeNodeItem
                      key={node.path}
                      node={node}
                      depth={0}
                      selectedFile={selectedFile}
                      onSelectFile={openFile}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-navy-700/80 bg-white dark:bg-navy-850/80 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-navy-800 flex items-center justify-between bg-slate-50 dark:bg-navy-900/60">
              <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                {selectedFile || "Select a file from the project tree"}
              </span>
            </div>
            <pre className="flex-1 p-4 text-xs font-mono overflow-auto max-h-[430px] leading-relaxed text-slate-800 dark:text-slate-200">
              {selectedFile
                ? fileContent
                : "// Click any source file on the left to inspect its contents."}
            </pre>
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setModalOpen(false)}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleCreateProject}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-navy-700 bg-white dark:bg-navy-900 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">Create New Project</h2>
                <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., AuthGateway Service"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Primary Language</label>
                <select
                  value={newLang}
                  onChange={(e) => setNewLang(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm"
                >
                  <option>Python</option>
                  <option>TypeScript</option>
                  <option>JavaScript</option>
                  <option>Mixed</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  rows={3}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Brief summary of the application or repository..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-navy-700 bg-slate-50 dark:bg-navy-850 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 text-white text-sm font-semibold"
              >
                {creating ? "Creating..." : "Create Project"}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
