#!/usr/bin/env node

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const PORT = 3000;

// Status folders to scan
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
    
    // Check archive subfolders
    let files = [];
    if (folder === 'archive') {
      const archiveDirs = fs.readdirSync(folderPath, { withFileTypes: true })
        .filter(dirent => dirent.isDirectory())
        .map(dirent => dirent.name);
      
      for (const archiveDir of archiveDirs) {
        const archivePath = path.join(folderPath, archiveDir);
        const archiveFiles = fs.readdirSync(archivePath)
          .filter(f => f.endsWith('.md'))
          .map(f => ({ file: f, path: path.join(archivePath, f), folder: folder }));
        files.push(...archiveFiles);
      }
    } else {
      files = fs.readdirSync(folderPath)
        .filter(f => f.endsWith('.md'))
        .map(f => ({ file: f, path: path.join(folderPath, f), folder: folder }));
    }
    
    for (const fileInfo of files) {
      try {
        const content = fs.readFileSync(fileInfo.path, 'utf8');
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
          filename: fileInfo.file,
          folder: fileInfo.folder
        };
        
        tasks.push(task);
      } catch (error) {
        console.warn(`Warning: Could not parse ${fileInfo.path}: ${error.message}`);
      }
    }
  }
  
  return tasks;
}

// Get MIME type for file
function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml'
  };
  return mimeTypes[ext] || 'application/octet-stream';
}

// Create HTTP server
const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const pathname = parsedUrl.pathname;
  
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  
  // Handle OPTIONS request
  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }
  
  // API endpoint for tasks
  if (pathname === '/api/tasks') {
    try {
      const tasks = scanAllTasks();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tasks, timestamp: new Date().toISOString() }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }
  
  // Serve static files
  let filePath = path.join(__dirname, pathname === '/' ? 'index.html' : pathname);
  
  // Security check - prevent directory traversal
  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/html' });
        res.end('<h1>404 Not Found</h1>');
      } else {
        res.writeHead(500, { 'Content-Type': 'text/html' });
        res.end('<h1>500 Internal Server Error</h1>');
      }
    } else {
      res.writeHead(200, { 'Content-Type': getMimeType(filePath) });
      res.end(data);
    }
  });
});

// Start server
server.listen(PORT, () => {
  console.log(`\n🚀 Project Tracker Dashboard Server`);
  console.log(`==================================`);
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`\nPress Ctrl+C to stop the server\n`);
});

// Handle server errors
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Error: Port ${PORT} is already in use.`);
    console.error(`   Please stop the other server or use a different port.\n`);
  } else {
    console.error(`\n❌ Server error: ${err.message}\n`);
  }
  process.exit(1);
});

