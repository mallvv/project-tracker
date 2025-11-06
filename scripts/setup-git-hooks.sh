#!/bin/bash

# Setup Git Hooks for Project Tracker
# This script initializes git, sets up hooks, and configures .gitignore

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Get the project tracker root directory (parent of scripts folder)
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
GIT_DIR="$PROJECT_ROOT/.git"
HOOKS_DIR="$GIT_DIR/hooks"
GITIGNORE_FILE="$PROJECT_ROOT/.gitignore"

echo -e "${GREEN}Project Tracker Git Hooks Setup${NC}"
echo "=================================="
echo ""

# 1. Initialize git if not present
if [ ! -d "$GIT_DIR" ]; then
    echo -e "${YELLOW}Git not initialized. Initializing...${NC}"
    cd "$PROJECT_ROOT"
    git init
    echo -e "${GREEN}✓ Git initialized${NC}"
else
    echo -e "${GREEN}✓ Git already initialized${NC}"
fi

# Ensure hooks directory exists
mkdir -p "$HOOKS_DIR"

echo ""

# 2. Create pre-commit hook
echo -e "${YELLOW}Creating pre-commit hook...${NC}"
cat > "$HOOKS_DIR/pre-commit" << 'EOF'
#!/bin/bash

# Pre-commit hook: Generate dashboard before commit
# This ensures the dashboard is always up-to-date in the repository

PROJECT_ROOT="$(git rev-parse --show-toplevel)"
DASHBOARD_SCRIPT="$PROJECT_ROOT/scripts/generate-dashboard.js"

if [ -f "$DASHBOARD_SCRIPT" ]; then
    echo "Generating dashboard..."
    node "$DASHBOARD_SCRIPT" > /dev/null 2>&1
    
    if [ $? -eq 0 ]; then
        # Add dashboard to staging if it was modified
        git add "$PROJECT_ROOT/dashboard.md" 2>/dev/null || true
        echo "✓ Dashboard updated"
    else
        echo "Warning: Dashboard generation failed, but continuing with commit"
    fi
fi

exit 0
EOF

chmod +x "$HOOKS_DIR/pre-commit"
echo -e "${GREEN}✓ Pre-commit hook created${NC}"

# 3. Create post-commit hook
echo -e "${YELLOW}Creating post-commit hook...${NC}"
cat > "$HOOKS_DIR/post-commit" << 'EOF'
#!/bin/bash

# Post-commit hook: Log changes to changelog
# This creates a simple changelog of committed changes

PROJECT_ROOT="$(git rev-parse --show-toplevel)"
CHANGELOG_FILE="$PROJECT_ROOT/CHANGELOG.md"
COMMIT_HASH=$(git rev-parse --short HEAD)
COMMIT_DATE=$(date '+%Y-%m-%d %H:%M:%S')
COMMIT_MSG=$(git log -1 --pretty=%B)

# Create changelog file if it doesn't exist
if [ ! -f "$CHANGELOG_FILE" ]; then
    cat > "$CHANGELOG_FILE" << 'CHANGELOG_EOF'
# Changelog

All notable changes to this project tracker will be documented in this file.

CHANGELOG_EOF
fi

# Append new entry
{
    echo ""
    echo "## $COMMIT_DATE"
    echo ""
    echo "**Commit:** \`$COMMIT_HASH\`"
    echo ""
    echo "$COMMIT_MSG" | sed 's/^/  - /'
    echo ""
} >> "$CHANGELOG_FILE"

# Add changelog to next commit (but don't fail if it's already staged)
git add "$CHANGELOG_FILE" 2>/dev/null || true

echo "✓ Changelog updated"
EOF

chmod +x "$HOOKS_DIR/post-commit"
echo -e "${GREEN}✓ Post-commit hook created${NC}"

# 4. Set up .gitignore
echo -e "${YELLOW}Setting up .gitignore...${NC}"

# Check if .gitignore exists
if [ ! -f "$GITIGNORE_FILE" ]; then
    touch "$GITIGNORE_FILE"
fi

# Function to add ignore pattern if it doesn't exist
add_ignore_pattern() {
    local pattern="$1"
    if ! grep -Fxq "$pattern" "$GITIGNORE_FILE" 2>/dev/null; then
        echo "$pattern" >> "$GITIGNORE_FILE"
        echo -e "  ${GREEN}+${NC} Added: $pattern"
    else
        echo -e "  ${YELLOW}~${NC} Already exists: $pattern"
    fi
}

# Add common ignore patterns
echo "  Adding ignore patterns..."

add_ignore_pattern "# Dependencies"
add_ignore_pattern "node_modules/"
add_ignore_pattern "package-lock.json"
add_ignore_pattern "yarn.lock"

add_ignore_pattern "# Temporary files"
add_ignore_pattern "*.tmp"
add_ignore_pattern "*.temp"
add_ignore_pattern ".DS_Store"
add_ignore_pattern "Thumbs.db"

add_ignore_pattern "# IDE files"
add_ignore_pattern ".vscode/"
add_ignore_pattern ".idea/"
add_ignore_pattern "*.swp"
add_ignore_pattern "*.swo"
add_ignore_pattern "*~"

add_ignore_pattern "# Logs"
add_ignore_pattern "*.log"
add_ignore_pattern "logs/"

add_ignore_pattern "# Environment files"
add_ignore_pattern ".env"
add_ignore_pattern ".env.local"

add_ignore_pattern "# Build artifacts"
add_ignore_pattern "dist/"
add_ignore_pattern "build/"

echo ""
echo -e "${GREEN}✓ .gitignore configured${NC}"

echo ""
echo -e "${GREEN}=================================="
echo -e "Setup complete!${NC}"
echo ""
echo "Git hooks have been configured:"
echo "  • Pre-commit: Generates dashboard before each commit"
echo "  • Post-commit: Updates CHANGELOG.md with commit details"
echo ""
echo "You can now:"
echo "  • Commit your changes: git add . && git commit -m 'Initial commit'"
echo "  • The dashboard will be auto-generated before commits"
echo "  • The changelog will be updated after commits"
echo ""

