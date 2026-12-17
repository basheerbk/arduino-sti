#!/usr/bin/env bash
# Puts the built site on the AWS server (Tinkerbit, Mumbai). Run from the project folder:
#   bash deploy/upload.sh
# Each upload goes into its own folder and then becomes "current" in one step, so visitors never
# see half an update. The last 3 uploads are kept; `bash deploy/upload.sh back` returns to the one before.
set -euo pipefail
HOST="${MAKERSHOP_HOST:-ec2-user@13.127.144.30}"
KEY="${MAKERSHOP_KEY:-$HOME/Downloads/pem -key/tinkerbit-key.pem}"
SSH=(ssh -i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes "$HOST")
ROOT=/var/www/makershop

if [ "${1:-}" = back ]; then
  "${SSH[@]}" "cd $ROOT/releases && prev=\$(ls -1 | sort | tail -2 | head -1) && ln -sfn $ROOT/releases/\$prev $ROOT/current.new && mv -T $ROOT/current.new $ROOT/current && echo now serving \$prev"
  exit
fi

npm run build
NAME=$(date -u +%Y%m%d-%H%M%S)
tar -C dist -czf - . | "${SSH[@]}" "set -e
  mkdir -p $ROOT/releases/$NAME && tar -xzf - -C $ROOT/releases/$NAME
  test -f $ROOT/releases/$NAME/home.html
  ln -sfn $ROOT/releases/$NAME $ROOT/current.new && mv -T $ROOT/current.new $ROOT/current
  cd $ROOT/releases && ls -1 | sort | head -n -3 | xargs -r rm -rf
  echo now serving $NAME"
