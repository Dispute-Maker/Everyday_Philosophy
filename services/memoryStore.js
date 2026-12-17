const mongoose = require("mongoose");
const { randomBytes } = require("crypto");

// In-memory store used automatically when MongoDB is not connected
const memoryStore = {
  themes: [],
  users: [],
  blogs: [],
  comments: [],
  votes: [],
  reports: [],
  mediaAssets: [],
};

function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

function generateId() {
  return randomBytes(12).toString("hex");
}

module.exports = {
  memoryStore,
  isDbConnected,
  generateId,
};
