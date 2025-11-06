#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Status to folder mapping
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

// Valid status values
const VALID_STATUSES = Object.keys(STATUS_FOLDERS);

// Find task file across all status folders
function findTaskFile(taskId) {
  const searchFolders = Object.values(STATUS_FOLDERS);
  
  for (const folder of searchFolders) {
    const folderPath = path.join(PROJECT_ROOT, folder);
    if (!fs.existsSync(folderPath)) {
      continue;
    }
    
    const files = fs.readdirSync(folderPath);
    for (const file of files) {
      if (file.endsWith('.md') && file.startsWith(taskId)) {
        return {
          filePath: path.join(folderPath, file),
          folder: folder,
          filename: file
        };
      }
    }
  }
  
  return null;
}

// Parse YAML frontmatter from markdown
function parseFrontmatter(content) {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    throw new Error('Invalid frontmatter format');
  }
  
  const frontmatterText = match[1];
  const bodyContent = match[2];
  
  // Parse YAML frontmatter (simple parser for key: value pairs)
  const frontmatter = {};
  const lines = frontmatterText.split('\n');
  
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    
    const colonIndex = trimmed.indexOf(':');
    if (colonIndex === -1) continue;
    
    const key = trimmed.substring(0, colonIndex).trim();
    let value = trimmed.substring(colonIndex + 1).trim();
    
    // Remove quotes if present
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    
    // Handle arrays (simple case for tags)
    if (value.startsWith('[') && value.endsWith(']')) {
      const arrayContent = value.slice(1, -1).trim();
      frontmatter[key] = arrayContent ? arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent };
}

// Update frontmatter status field
function updateFrontmatterStatus(frontmatterText, newStatus) {
  // Replace the status field, handling comments
  const statusRegex = /^(status:\s*)([^\s#]+)(\s*#.*)?$/m;
  return frontmatterText.replace(statusRegex, `$1${newStatus}$3`);
}

// Add status change comment to the comments section
function addStatusChangeComment(bodyContent, oldStatus, newStatus) {
  const timestamp = getCurrentTimestamp();
  const commentEntry = `### ${timestamp} - System\nStatus changed from \`${oldStatus}\` to \`${newStatus}\`.\n`;
  
  // Find the Comments section
  const commentsRegex = /(## Comments\s*\n)/;
  const match = bodyContent.match(commentsRegex);
  
  if (match) {
    // Insert comment after the Comments header
    const insertIndex = match.index + match[0].length;
    return bodyContent.slice(0, insertIndex) + '\n' + commentEntry + '\n' + bodyContent.slice(insertIndex);
  } else {
    // If Comments section doesn't exist, add it at the end
    return bodyContent + '\n\n## Comments\n\n' + commentEntry;
  }
}

// Get current timestamp in YYYY-MM-DD format
function getCurrentTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Reconstruct the full markdown content with updated frontmatter
function reconstructMarkdown(frontmatterText, bodyContent) {
  return `---\n${frontmatterText}\n---\n\n${bodyContent}`;
}

// Main function
function moveTask() {
  try {
    // Get command-line arguments
    const args = process.argv.slice(2);
    
    if (args.length < 2) {
      console.error('Usage: node move-task.js <task-id> <target-status>');
      console.error('Example: node move-task.js TASK-001 in-progress');
      console.error(`Valid statuses: ${VALID_STATUSES.join(', ')}`);
      process.exit(1);
    }
    
    const taskId = args[0].toUpperCase();
    const targetStatus = args[1].toLowerCase();
    
    // Validate task ID format
    if (!taskId.match(/^TASK-\d+$/)) {
      console.error(`Error: Invalid task ID format "${taskId}". Expected format: TASK-XXX`);
      process.exit(1);
    }
    
    // Validate target status
    if (!VALID_STATUSES.includes(targetStatus)) {
      console.error(`Error: Invalid status "${targetStatus}"`);
      console.error(`Valid statuses: ${VALID_STATUSES.join(', ')}`);
      process.exit(1);
    }
    
    // Find the task file
    console.log(`Searching for task ${taskId}...`);
    const taskInfo = findTaskFile(taskId);
    
    if (!taskInfo) {
      console.error(`Error: Task ${taskId} not found in any status folder`);
      process.exit(1);
    }
    
    console.log(`Found task in: ${taskInfo.folder}/${taskInfo.filename}`);
    
    // Check if already in target folder
    const targetFolder = STATUS_FOLDERS[targetStatus];
    if (taskInfo.folder === targetFolder) {
      console.log(`Task is already in ${targetFolder} folder`);
      process.exit(0);
    }
    
    // Read the task file
    const taskContent = fs.readFileSync(taskInfo.filePath, 'utf8');
    
    // Parse frontmatter and body
    const { frontmatter, bodyContent } = parseFrontmatter(taskContent);
    const oldStatus = frontmatter.status || 'unknown';
    
    // Update frontmatter status
    const frontmatterLines = taskContent.match(/^---\s*\n([\s\S]*?)\n---\s*\n/)[1];
    const updatedFrontmatter = updateFrontmatterStatus(frontmatterLines, targetStatus);
    
    // Add status change comment
    const updatedBody = addStatusChangeComment(bodyContent, oldStatus, targetStatus);
    
    // Reconstruct the full content
    const updatedContent = reconstructMarkdown(updatedFrontmatter, updatedBody);
    
    // Determine target path
    const targetPath = path.join(PROJECT_ROOT, targetFolder);
    const targetFilePath = path.join(targetPath, taskInfo.filename);
    
    // Ensure target folder exists
    if (!fs.existsSync(targetPath)) {
      fs.mkdirSync(targetPath, { recursive: true });
    }
    
    // Check if file already exists in target (shouldn't happen, but safety check)
    if (fs.existsSync(targetFilePath) && taskInfo.filePath !== targetFilePath) {
      console.error(`Error: File ${taskInfo.filename} already exists in ${targetFolder} folder`);
      process.exit(1);
    }
    
    // Write to new location
    fs.writeFileSync(targetFilePath, updatedContent, 'utf8');
    
    // Delete from old location (if different path)
    if (taskInfo.filePath !== targetFilePath) {
      fs.unlinkSync(taskInfo.filePath);
    }
    
    console.log(`\n✅ Success! Task moved from ${taskInfo.folder} to ${targetFolder}`);
    console.log(`   Task ID: ${taskId}`);
    console.log(`   Status: ${oldStatus} → ${targetStatus}`);
    console.log(`   File: ${targetFolder}/${taskInfo.filename}\n`);
    
  } catch (error) {
    console.error('Error moving task:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
moveTask();

