#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Get the project tracker root directory (parent of scripts folder)
const PROJECT_ROOT = path.resolve(__dirname, '..');

// Status folders to search
const STATUS_FOLDERS = {
  'backlog': 'backlog',
  'todo': 'todo',
  'in-progress': 'in-progress',
  'review': 'review',
  'done': 'done',
  'archive': 'archive'
};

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
    
    // Remove inline comments
    const commentIndex = value.indexOf('#');
    if (commentIndex !== -1) {
      value = value.substring(0, commentIndex).trim();
    }
    
    // Remove quotes if present
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    
    // Handle arrays (for tags)
    if (value.startsWith('[') && value.endsWith(']')) {
      const arrayContent = value.slice(1, -1).trim();
      frontmatter[key] = arrayContent ? arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent, frontmatterText };
}

// Get current timestamp in YYYY-MM-DD format
function getCurrentTimestamp() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Extract @mentions from comment text
function extractMentions(commentText) {
  const mentionRegex = /@(\w+)/g;
  const mentions = [];
  let match;
  
  while ((match = mentionRegex.exec(commentText)) !== null) {
    mentions.push(match[1]);
  }
  
  return [...new Set(mentions)]; // Remove duplicates
}

// Format mentions in comment
function formatMentions(mentions) {
  if (mentions.length === 0) return '';
  return `\n*Mentioned: ${mentions.map(m => `@${m}`).join(', ')}*`;
}

// Add comment to the comments section
function addComment(bodyContent, commentText, author) {
  const timestamp = getCurrentTimestamp();
  const mentions = extractMentions(commentText);
  const mentionsText = formatMentions(mentions);
  
  // Format the comment entry
  const commentEntry = `### ${timestamp} - ${author}\n${commentText}${mentionsText}\n`;
  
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

// Reconstruct the full markdown content
function reconstructMarkdown(frontmatterText, bodyContent) {
  return `---\n${frontmatterText}\n---\n\n${bodyContent}`;
}

// Get author from environment variable or arguments
function getAuthor() {
  // Check for AUTHOR environment variable
  if (process.env.AUTHOR) {
    return process.env.AUTHOR;
  }
  
  // Check for GIT_AUTHOR_NAME or USER
  if (process.env.GIT_AUTHOR_NAME) {
    return process.env.GIT_AUTHOR_NAME;
  }
  
  if (process.env.USER) {
    return process.env.USER;
  }
  
  return 'User';
}

// Send notification for mentions (console log for now)
function notifyMentions(taskId, taskTitle, mentions, author) {
  if (mentions.length === 0) return;
  
  console.log('\n📧 Notifications (console):');
  console.log(`   Task: ${taskId} - ${taskTitle}`);
  console.log(`   Comment by: ${author}`);
  console.log(`   Mentioned: ${mentions.map(m => `@${m}`).join(', ')}`);
  console.log(`   You can integrate this with email/Slack/etc. in the future.\n`);
}

// Main function
function addCommentMain() {
  try {
    const args = process.argv.slice(2);
    
    if (args.length < 2) {
      console.error('Usage: node add-comment.js <task-id> <comment-text> [author]');
      console.error('Example: node add-comment.js TASK-001 "Fixed the bug in authentication"');
      console.error('Example: node add-comment.js TASK-001 "Need review @john @jane"');
      console.error('Example: node add-comment.js TASK-001 "Updated status" "John Doe"');
      console.error('\nNote: Author can also be set via AUTHOR environment variable');
      console.error('      Mentions can be added using @username format in comment text');
      process.exit(1);
    }
    
    const taskId = args[0].toUpperCase();
    const commentText = args[1];
    const author = args[2] || getAuthor();
    
    // Validate task ID format
    if (!taskId.match(/^TASK-\d+$/)) {
      console.error(`Error: Invalid task ID format "${taskId}". Expected format: TASK-XXX`);
      process.exit(1);
    }
    
    // Validate comment text
    if (!commentText || commentText.trim().length === 0) {
      console.error('Error: Comment text cannot be empty');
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
    
    // Read the task file
    const taskContent = fs.readFileSync(taskInfo.filePath, 'utf8');
    
    // Parse frontmatter and body
    const { frontmatter, bodyContent, frontmatterText } = parseFrontmatter(taskContent);
    const taskTitle = frontmatter.title || 'Untitled';
    
    // Extract mentions
    const mentions = extractMentions(commentText);
    
    // Add comment
    const updatedBody = addComment(bodyContent, commentText, author);
    
    // Reconstruct the full content
    const updatedContent = reconstructMarkdown(frontmatterText, updatedBody);
    
    // Write back to file
    fs.writeFileSync(taskInfo.filePath, updatedContent, 'utf8');
    
    console.log(`\n✅ Comment added successfully!`);
    console.log(`   Task ID: ${taskId}`);
    console.log(`   Task: ${taskTitle}`);
    console.log(`   Author: ${author}`);
    console.log(`   File: ${taskInfo.folder}/${taskInfo.filename}\n`);
    
    // Notify mentions
    if (mentions.length > 0) {
      notifyMentions(taskId, taskTitle, mentions, author);
    }
    
  } catch (error) {
    console.error('Error adding comment:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
addCommentMain();

