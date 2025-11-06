#!/usr/bin/env node

// Show available commands for the project tracker

let chalk;
try {
  chalk = require('chalk');
} catch (e) {
  // Fallback if chalk is not installed
  chalk = {
    bold: (str) => str,
    cyan: (str) => str,
    green: (str) => str,
    gray: (str) => str
  };
}

console.log('');
console.log(chalk.bold.cyan('═══════════════════════════════════════════════════════════════'));
console.log(chalk.bold.cyan('  Project Tracker - Available Commands'));
console.log(chalk.bold.cyan('═══════════════════════════════════════════════════════════════'));
console.log('');

console.log(chalk.bold('Task Management:'));
console.log('');
console.log('  ' + chalk.green('npm run create') + '              Create a new task');
console.log('  ' + chalk.green('npm run move') + ' <id> <status>   Move task to different status');
console.log('  ' + chalk.green('npm run assign') + ' <id> <email>  Assign task to team member');
console.log('  ' + chalk.green('npm run comment') + ' <id> <text>  Add comment to task');
console.log('  ' + chalk.green('npm run search') + ' [options]    Search tasks by criteria');
console.log('  ' + chalk.green('npm run bulk-update') + '        Update multiple tasks at once');
console.log('');

console.log(chalk.bold('Reports & Analytics:'));
console.log('');
console.log('  ' + chalk.green('npm run dashboard') + '         Generate project dashboard');
console.log('  ' + chalk.green('npm run report') + '             Generate weekly status report');
console.log('  ' + chalk.green('npm run standup') + '            Generate daily standup report');
console.log('  ' + chalk.green('npm run my-tasks') + ' <user>     Show tasks for a team member');
console.log('');

console.log(chalk.bold('Maintenance:'));
console.log('');
console.log('  ' + chalk.green('npm run archive') + '           Archive tasks older than 30 days');
console.log('  ' + chalk.green('npm run validate') + '            Validate all task files');
console.log('  ' + chalk.green('npm run setup-hooks') + '        Setup git hooks');
console.log('');

console.log(chalk.bold('Examples:'));
console.log('');
console.log('  ' + chalk.gray('# Create a new task'));
console.log('  npm run create');
console.log('');
console.log('  ' + chalk.gray('# Move task to in-progress'));
console.log('  npm run move TASK-001 in-progress');
console.log('');
console.log('  ' + chalk.gray('# Assign task to team member'));
console.log('  npm run assign TASK-001 john@example.com');
console.log('');
console.log('  ' + chalk.gray('# Search for high priority tasks'));
console.log('  npm run search --priority high');
console.log('');
console.log('  ' + chalk.gray('# Generate dashboard'));
console.log('  npm run dashboard');
console.log('');

console.log(chalk.bold('For more details, check the README.md file.'));
console.log('');

