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

// Parse YAML frontmatter from markdown
function parseFrontmatter(content) {
  const frontmatterRegex = /^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/;
  const match = content.match(frontmatterRegex);
  
  if (!match) {
    return null;
  }
  
  const frontmatterText = match[1];
  const bodyContent = match[2];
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
      frontmatter[key] = arrayContent ? 
        arrayContent.split(',').map(v => v.trim().replace(/^["']|["']$/g, '')) : [];
    } else {
      frontmatter[key] = value;
    }
  }
  
  return { frontmatter, bodyContent };
}

// Scan all status folders and collect task data
function scanAllTasks() {
  const tasks = [];
  
  for (const [status, folder] of Object.entries(STATUS_FOLDERS)) {
    const folderPath = path.join(PROJECT_ROOT, folder);
    
    if (!fs.existsSync(folderPath)) {
      continue;
    }
    
    const files = fs.readdirSync(folderPath);
    
    for (const file of files) {
      if (!file.endsWith('.md')) continue;
      
      const filePath = path.join(folderPath, file);
      
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const parsed = parseFrontmatter(content);
        
        if (!parsed || !parsed.frontmatter.id) continue;
        
        const frontmatter = parsed.frontmatter;
        const task = {
          id: frontmatter.id,
          title: frontmatter.title || 'Untitled',
          type: frontmatter.type || 'unknown',
          priority: frontmatter.priority || 'low',
          assignee: frontmatter.assignee || 'Unassigned',
          createdDate: frontmatter.created_date || '',
          dueDate: frontmatter.due_date || '',
          tags: frontmatter.tags || [],
          status: frontmatter.status || status,
          filename: file,
          folder: folder,
          filePath: filePath,
          bodyContent: parsed.bodyContent
        };
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${filePath}: ${error.message}`);
      }
    }
  }
  
  return tasks;
}

// Search tasks based on criteria
function searchTasks(tasks, criteria) {
  return tasks.filter(task => {
    // AND logic: all specified criteria must match
    
    // Search by assignee
    if (criteria.assignee) {
      const taskAssignee = (task.assignee || '').toLowerCase();
      const searchAssignee = criteria.assignee.toLowerCase();
      if (!taskAssignee.includes(searchAssignee)) {
        return false;
      }
    }
    
    // Search by priority
    if (criteria.priority) {
      const taskPriority = (task.priority || '').toLowerCase();
      const searchPriority = criteria.priority.toLowerCase();
      if (taskPriority !== searchPriority) {
        return false;
      }
    }
    
    // Search by type
    if (criteria.type) {
      const taskType = (task.type || '').toLowerCase();
      const searchType = criteria.type.toLowerCase();
      if (taskType !== searchType) {
        return false;
      }
    }
    
    // Search by tags (must contain at least one of the specified tags)
    if (criteria.tags && criteria.tags.length > 0) {
      const taskTags = (task.tags || []).map(t => t.toLowerCase());
      const searchTags = criteria.tags.map(t => t.toLowerCase());
      const hasMatchingTag = searchTags.some(tag => taskTags.includes(tag));
      if (!hasMatchingTag) {
        return false;
      }
    }
    
    // Search by keyword (searches in title, description, and comments)
    if (criteria.keyword) {
      const keyword = criteria.keyword.toLowerCase();
      const searchableText = [
        task.id,
        task.title,
        task.type,
        task.priority,
        task.assignee,
        task.bodyContent
      ].join(' ').toLowerCase();
      
      if (!searchableText.includes(keyword)) {
        return false;
      }
    }
    
    return true;
  });
}

// Format search results as a table
function formatResults(results) {
  if (results.length === 0) {
    return 'No tasks found matching the search criteria.';
  }
  
  // Calculate column widths
  const maxTitleLength = Math.max(20, ...results.map(t => t.title.length));
  const maxAssigneeLength = Math.max(10, ...results.map(t => (t.assignee || 'Unassigned').length));
  
  // Header
  let output = '\n';
  output += '┌────────────┬' + '─'.repeat(Math.max(maxTitleLength, 30) + 2) + '┬──────────┬────────────┬──────────┬──────────────┐\n';
  output += '│ Task ID    │ ' + 'Title'.padEnd(Math.max(maxTitleLength, 30)) + ' │ Priority │ Assignee   │ Status   │ Location      │\n';
  output += '├────────────┼' + '─'.repeat(Math.max(maxTitleLength, 30) + 2) + '┼──────────┼────────────┼──────────┼──────────────┤\n';
  
  // Rows
  for (const task of results) {
    const title = (task.title.length > Math.max(maxTitleLength, 30) ? 
      task.title.substring(0, Math.max(maxTitleLength, 27)) + '...' : 
      task.title).padEnd(Math.max(maxTitleLength, 30));
    const assignee = (task.assignee || 'Unassigned').padEnd(10);
    const priority = task.priority.padEnd(8);
    const status = task.status.padEnd(8);
    const location = task.folder.padEnd(12);
    
    output += `│ ${task.id.padEnd(10)} │ ${title} │ ${priority} │ ${assignee} │ ${status} │ ${location} │\n`;
  }
  
  // Footer
  output += '└────────────┴' + '─'.repeat(Math.max(maxTitleLength, 30) + 2) + '┴──────────┴────────────┴──────────┴──────────────┘\n';
  
  return output;
}

// Display detailed results
function displayDetailedResults(results) {
  if (results.length === 0) {
    return;
  }
  
  console.log('\n📋 Detailed Results:\n');
  
  for (const task of results) {
    console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
    console.log(`Task ID: ${task.id}`);
    console.log(`Title: ${task.title}`);
    console.log(`Type: ${task.type}`);
    console.log(`Priority: ${task.priority}`);
    console.log(`Assignee: ${task.assignee || 'Unassigned'}`);
    console.log(`Status: ${task.status}`);
    console.log(`Location: ${task.folder}/${task.filename}`);
    console.log(`Created: ${task.createdDate || 'N/A'}`);
    console.log(`Due Date: ${task.dueDate || 'N/A'}`);
    if (task.tags && task.tags.length > 0) {
      console.log(`Tags: ${task.tags.join(', ')}`);
    }
    console.log(`File: ${task.filePath}`);
    console.log('');
  }
}

// Parse command-line arguments
function parseArguments() {
  const args = process.argv.slice(2);
  const criteria = {};
  
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    
    if (arg === '--assignee' && i + 1 < args.length) {
      criteria.assignee = args[++i];
    } else if (arg === '--priority' && i + 1 < args.length) {
      criteria.priority = args[++i];
    } else if (arg === '--type' && i + 1 < args.length) {
      criteria.type = args[++i];
    } else if (arg === '--tags' && i + 1 < args.length) {
      criteria.tags = args[++i].split(',').map(t => t.trim());
    } else if (arg === '--keyword' && i + 1 < args.length) {
      criteria.keyword = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      return null; // Signal to show help
    } else if (!arg.startsWith('--')) {
      // If it doesn't start with --, treat as keyword
      criteria.keyword = arg;
    }
  }
  
  return criteria;
}

// Show help message
function showHelp() {
  console.log('\nUsage: node search-tasks.js [options] [keyword]');
  console.log('\nSearch Options:');
  console.log('  --assignee <email>    Search by assignee (partial match)');
  console.log('  --priority <level>     Search by priority (high/medium/low)');
  console.log('  --type <type>         Search by type (feature/bug/enhancement)');
  console.log('  --tags <tag1,tag2>    Search by tags (comma-separated, matches any tag)');
  console.log('  --keyword <text>      Search in title, description, and comments');
  console.log('  [keyword]             Shorthand for --keyword (if no -- prefix)');
  console.log('\nExamples:');
  console.log('  node search-tasks.js --priority high');
  console.log('  node search-tasks.js --assignee john@example.com');
  console.log('  node search-tasks.js --type bug --priority high');
  console.log('  node search-tasks.js --tags blocked,urgent');
  console.log('  node search-tasks.js authentication');
  console.log('  node search-tasks.js --keyword "user login" --priority high\n');
}

// Main function
function searchTasksMain() {
  try {
    const criteria = parseArguments();
    
    if (criteria === null) {
      showHelp();
      process.exit(0);
    }
    
    // Check if any criteria provided
    const hasCriteria = Object.keys(criteria).length > 0;
    if (!hasCriteria) {
      console.error('Error: No search criteria provided.');
      showHelp();
      process.exit(1);
    }
    
    console.log('Scanning task files...');
    const allTasks = scanAllTasks();
    
    console.log(`Found ${allTasks.length} total tasks`);
    console.log('Searching...');
    
    // Display search criteria
    const criteriaList = [];
    if (criteria.assignee) criteriaList.push(`assignee: ${criteria.assignee}`);
    if (criteria.priority) criteriaList.push(`priority: ${criteria.priority}`);
    if (criteria.type) criteriaList.push(`type: ${criteria.type}`);
    if (criteria.tags) criteriaList.push(`tags: ${criteria.tags.join(', ')}`);
    if (criteria.keyword) criteriaList.push(`keyword: ${criteria.keyword}`);
    
    console.log(`\nSearch criteria: ${criteriaList.join(', ')}`);
    console.log('(Using AND logic - all criteria must match)\n');
    
    const results = searchTasks(allTasks, criteria);
    
    console.log(`Found ${results.length} matching task(s)\n`);
    
    // Display formatted table
    console.log(formatResults(results));
    
    // Display detailed results if there are matches
    if (results.length > 0 && results.length <= 20) {
      displayDetailedResults(results);
    } else if (results.length > 20) {
      console.log(`\n⚠️  Too many results (${results.length}). Showing summary table only.`);
      console.log('   Use more specific search criteria to see detailed results.\n');
    }
    
  } catch (error) {
    console.error('Error searching tasks:', error.message);
    if (error.stack) {
      console.error(error.stack);
    }
    process.exit(1);
  }
}

// Run the script
searchTasksMain();

