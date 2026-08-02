// personal-os/lib/chores_store.js
const fs = require("fs");

function defaultData() {
  return { chores: [] };
}

function todayStr() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateUTC(str) {
  const [y, m, d] = str.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDays(laterStr, earlierStr) {
  return Math.round((parseDateUTC(laterStr) - parseDateUTC(earlierStr)) / 86400000);
}

function readChores(filePath) {
  if (!fs.existsSync(filePath)) {
    const data = defaultData();
    writeChores(filePath, data);
    return data;
  }
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function validateChore(chore, index) {
  if (typeof chore.name !== "string" || chore.name.length === 0) {
    throw new Error(`chore[${index}]: name must be a non-empty string`);
  }
  if (!Number.isInteger(chore.intervalDays) || chore.intervalDays <= 0) {
    throw new Error(`chore[${index}]: intervalDays must be a positive integer`);
  }
}

function writeChores(filePath, data) {
  if (!Array.isArray(data.chores)) {
    throw new Error("chores must be an array");
  }
  data.chores.forEach(validateChore);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
}

function addChore(data, { name, intervalDays }) {
  const chore = {
    id: `chore-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    intervalDays,
    createdAt: todayStr(),
    lastCompleted: null,
    completionHistory: [],
    streak: 0,
  };
  return { ...data, chores: [...data.chores, chore] };
}

function computeDueStatus(chore, today) {
  if (chore.lastCompleted === null) {
    return today <= chore.createdAt ? "ok" : "overdue";
  }
  const daysSince = diffDays(today, chore.lastCompleted);
  return daysSince >= chore.intervalDays ? "overdue" : "ok";
}

function markChoreDone(data, id, completedOn = todayStr()) {
  const chore = data.chores.find(c => c.id === id);
  if (!chore) {
    throw new Error(`chore not found: ${id}`);
  }
  const wasOverdue = computeDueStatus(chore, completedOn) === "overdue";
  const updatedChore = {
    ...chore,
    lastCompleted: completedOn,
    completionHistory: [...chore.completionHistory, completedOn],
    streak: wasOverdue ? 1 : chore.streak + 1,
  };
  return { ...data, chores: data.chores.map(c => (c.id === id ? updatedChore : c)) };
}

function removeChore(data, id) {
  const chore = data.chores.find(c => c.id === id);
  if (!chore) {
    throw new Error(`chore not found: ${id}`);
  }
  return { ...data, chores: data.chores.filter(c => c.id !== id) };
}

function withDueStatus(data, today) {
  return {
    ...data,
    chores: data.chores.map(c => ({ ...c, dueStatus: computeDueStatus(c, today) })),
  };
}

function computeLongestStreak(chore) {
  let streak = 0;
  let longest = 0;
  let prev = null;
  for (const date of chore.completionHistory) {
    if (prev === null) {
      streak = 1;
    } else {
      const gap = diffDays(date, prev);
      streak = gap >= chore.intervalDays ? 1 : streak + 1;
    }
    longest = Math.max(longest, streak);
    prev = date;
  }
  return longest;
}

module.exports = {
  readChores, writeChores, addChore, markChoreDone, removeChore, withDueStatus, computeLongestStreak, todayStr,
};
