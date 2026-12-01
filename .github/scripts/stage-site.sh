#!/usr/bin/env bash
# Stage the publishable site files into apps/home/dist/ (gitignored), which
# the Pages workflow uploads. Run from apps/home. Only listed files are
# published, so project.json, README.md and the tool configs stay out.
set -euo pipefail

rm -rf dist
mkdir dist
cp index.html dist/
