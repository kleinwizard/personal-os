// personal-os/lib/projects_store.js
const fs = require("fs");

const VALID_STATUS = new Set(["active", "paused", "done"]);

function defaultData() {
  return { projects: [] };
}

function readProjects(filePath) {
  if (!fs.existsSync(filePath)) {
    const data = defaultData();
    writeProjects(filePath, data);
    return data;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeProjects(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function addProject(data, { title, notes }) {
  const project = {
    id: `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    notes: notes || "",
    status: "active",
  };
  return { ...data, projects: [...data.projects, project] };
}

function updateProjectStatus(data, id, status) {
  if (!VALID_STATUS.has(status)) {
    throw new Error(`invalid status: ${status}`);
  }
  const project = data.projects.find(p => p.id === id);
  if (!project) {
    throw new Error(`project not found: ${id}`);
  }
  return {
    ...data,
    projects: data.projects.map(p => (p.id === id ? { ...p, status } : p)),
  };
}

module.exports = { VALID_STATUS, readProjects, writeProjects, addProject, updateProjectStatus };
