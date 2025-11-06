#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const readline = require('readline');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');
const TEMPLATE_PATH = path.join(PROJECT_ROOT, 'templates', 'task-template.md');
const BACKLOG_PATH = path.join(PROJECT_ROOT, 'backlog');

// Create readline interface for user input
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

// Helper function to ask questions
function askQuestion(question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.trim());
    });
  });
}

// Slugify title for filename
function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '') // Remove special characters
    .replace(/[\s_-]+/g, '-') // Replace spaces, underscores, and multiple hyphens with single hyphen
    .replace(/^-+|-+$/g, ''); // Remove leading/trailing hyphens
}

// Find all existing task IDs in the project tracker
function findExistingTaskIds() {
  const taskIds = [];
  const directories = ['backlog', 'todo', 'in-progress', 'review', 'done', 'archive'];
  
  directories.forEach(dir => {
    const dirPath = path.join(PROJECT_ROOT, dir);
    if (fs.existsSync(dirPath)) {
      const files = fs.readdirSync(dirPath);
      files.forEach(file => {
        if (file.endsWith('.md')) {
          // Extract TASK-XXX pattern from filename
          const match = file.match(/TASK-(\d+)/);
          if (match) {
            taskIds.push(parseInt(match[1], 10));
          }
        }
      });
    }
  });
  
  return taskIds;
}

// Generate next task ID
function generateNextTaskId() {
  const existingIds = findExistingTaskIds();
  if (existingIds.length === 0) {
    return 'TASK-001';
  }
  const maxId = Math.max(...existingIds);
  const nextId = maxId + 1;
  return `TASK-${String(nextId).padStart(3, '0')}`;
}

// Get current date in YYYY-MM-DD format
function getCurrentDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Validate date format (YYYY-MM-DD)
function isValidDate(dateString) {
  const regex = /^\d{4}-\d{2}-\d{2}$/;
  if (!regex.test(dateString)) return false;
  const date = new Date(dateString);
  return date instanceof Date && !isNaN(date);
}

// Main function
async function createTask() {
  try {
    // Check if template exists
    if (!fs.existsSync(TEMPLATE_PATH)) {
      console.error(`Error: Template not found at ${TEMPLATE_PATH}`);
      process.exit(1);
    }

    // Ensure backlog directory exists
    if (!fs.existsSync(BACKLOG_PATH)) {
      fs.mkdirSync(BACKLOG_PATH, { recursive: true });
    }

    // Read template
    const template = fs.readFileSync(TEMPLATE_PATH, 'utf8');

    // Generate next task ID
    const taskId = generateNextTaskId();
    console.log(`\nGenerated Task ID: ${taskId}\n`);

    // Prompt for task details
    const title = await askQuestion('Enter task title: ');
    if (!title) {
      console.error('Error: Title is required');
      rl.close();
      process.exit(1);
    }

    console.log('\nType options: feature, bug, enhancement');
    let type = await askQuestion('Enter task type (default: feature): ');
    if (!type) type = 'feature';
    if (!['feature', 'bug', 'enhancement'].includes(type.toLowerCase())) {
      console.warn(`Warning: Invalid type "${type}", defaulting to "feature"`);
      type = 'feature';
    }

    console.log('\nPriority options: high, medium, low');
    let priority = await askQuestion('Enter priority (default: medium): ');
    if (!priority) priority = 'medium';
    if (!['high', 'medium', 'low'].includes(priority.toLowerCase())) {
      console.warn(`Warning: Invalid priority "${priority}", defaulting to "medium"`);
      priority = 'medium';
    }

    const assignee = await askQuestion('Enter assignee (optional): ');

    let dueDate = await askQuestion('Enter due date YYYY-MM-DD (optional): ');
    if (dueDate && !isValidDate(dueDate)) {
      console.warn(`Warning: Invalid date format "${dueDate}", skipping due date`);
      dueDate = '';
    }

    // Get current date
    const createdDate = getCurrentDate();

    // Replace template placeholders
    let taskContent = template
      .replace(/^id: TASK-XXX$/m, `id: ${taskId}`)
      .replace(/^title: "Task Title"$/m, `title: "${title}"`)
      .replace(/^type: feature # options: feature, bug, enhancement$/m, `type: ${type.toLowerCase()} # options: feature, bug, enhancement`)
      .replace(/^priority: medium # options: high, medium, low$/m, `priority: ${priority.toLowerCase()} # options: high, medium, low`)
      .replace(/^assignee: ""$/m, `assignee: "${assignee || ''}"`)
      .replace(/^created_date: YYYY-MM-DD$/m, `created_date: ${createdDate}`)
      .replace(/^due_date: YYYY-MM-DD$/m, `due_date: ${dueDate || createdDate}`)
      .replace(/^status: backlog # options: backlog, todo, in-progress, review, done$/m, `status: backlog # options: backlog, todo, in-progress, review, done`);

    // Generate filename
    const slugifiedTitle = slugify(title);
    const filename = `${taskId}-${slugifiedTitle}.md`;
    const filePath = path.join(BACKLOG_PATH, filename);

    // Check if file already exists
    if (fs.existsSync(filePath)) {
      console.error(`Error: File ${filename} already exists in backlog folder`);
      rl.close();
      process.exit(1);
    }

    // Write task file
    fs.writeFileSync(filePath, taskContent, 'utf8');

    console.log(`\n✅ Success! Task created: ${filePath}`);
    console.log(`   Task ID: ${taskId}`);
    console.log(`   Filename: ${filename}\n`);

    rl.close();
  } catch (error) {
    console.error('Error creating task:', error.message);
    rl.close();
    process.exit(1);
  }
}

// Run the script
createTask();

