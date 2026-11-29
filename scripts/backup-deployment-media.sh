#!/usr/bin/env bash
# Run with website writes stopped, before the matching database dump.
set +x
set -Eeuo pipefail
umask 077
backup_dir=$1
if [[ -n ${OCLR_MEDIA_DIR-} && -d "$OCLR_MEDIA_DIR" ]]; then
  tar -cf "$backup_dir/team-media.tar" -C "$OCLR_MEDIA_DIR" .
  tar -tf "$backup_dir/team-media.tar" >/dev/null
  (cd -- "$backup_dir" && sha256sum team-media.tar > team-media.tar.sha256)
  chmod 0600 "$backup_dir/team-media.tar" "$backup_dir/team-media.tar.sha256"
fi
