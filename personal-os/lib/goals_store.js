// personal-os/lib/goals_store.js
const fs = require("fs");

const VALID_STATUS = new Set(["active", "paused", "done"]);

function defaultData() {
  return { longTerm: [], dailyHistory: {} };
}

function readGoals(filePath) {
  if (!fs.existsSync(filePath)) {
    const data = defaultData();
    writeGoals(filePath, data);
    return data;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function writeGoals(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function addLongTermGoal(data, { title, notes }) {
  const goal = {
    id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    notes: notes || "",
    status: "active",
  };
  return { ...data, longTerm: [...data.longTerm, goal] };
}

function updateLongTermGoalStatus(data, id, status) {
  if (!VALID_STATUS.has(status)) {
    throw new Error(`invalid status: ${status}`);
  }
  const goal = data.longTerm.find(g => g.id === id);
  if (!goal) {
    throw new Error(`goal not found: ${id}`);
  }
  return {
    ...data,
    longTerm: data.longTerm.map(g => (g.id === id ? { ...g, status } : g)),
  };
}

function ensureTodayChecklist(data, todayStr) {
  if (data.dailyHistory[todayStr]) return data;
  return { ...data, dailyHistory: { ...data.dailyHistory, [todayStr]: [] } };
}

function addChecklistItem(data, todayStr, text) {
  const withToday = ensureTodayChecklist(data, todayStr);
  const items = withToday.dailyHistory[todayStr];
  return {
    ...withToday,
    dailyHistory: {
      ...withToday.dailyHistory,
      [todayStr]: [...items, { text, done: false }],
    },
  };
}

function toggleChecklistItem(data, todayStr, index) {
  const items = data.dailyHistory[todayStr];
  if (!items || !items[index]) {
    throw new Error(`no checklist item at index ${index} for ${todayStr}`);
  }
  const updated = items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));
  return {
    ...data,
    dailyHistory: { ...data.dailyHistory, [todayStr]: updated },
  };
}

module.exports = {
  VALID_STATUS,
  readGoals,
  writeGoals,
  addLongTermGoal,
  updateLongTermGoalStatus,
  ensureTodayChecklist,
  addChecklistItem,
  toggleChecklistItem,
};
