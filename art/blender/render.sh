#!/bin/sh
# art/blender/render.sh <set> [pieces…]: render a set (decor, machines, …) or some pieces of it.
set -e
cd "$(dirname "$0")"
set_name="$1"
shift
"${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}" -b --factory-startup --python-exit-code 1 -P "$set_name.py" -- "$@" 2>&1 | grep -E '^\[art\]|Error|error|Traceback|  File|    ' || true
