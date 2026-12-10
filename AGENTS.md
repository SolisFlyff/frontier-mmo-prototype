# Frontier MMO prototype sync

For completed Frontier web client, server integration, or 4Story extraction changes, sync the relevant files to the existing GitHub Desktop clone at C:\Users\Administrator\Documents\GitHub\frontier-mmo-prototype, or to a replacement clone the user confirms. Inspect the target status and upstream before copying. Preserve unrelated changes.

Keep extraction tools under tools/, the protocol bridge and setup guide under server/, and generated GLB and JSON files under output/. Keep original 4Story game files, database backups, compiled applications, local server logs, runtime configuration, and credentials outside commits. Publish generated high-quality GLB, PNG, BIN and KTX2 through Git LFS. Check the size of regular Git blobs and validate LFS objects before pushing.

After verifying the changes, stage the task files, commit, push to the branch's configured upstream, and verify that the local commit is reflected upstream. Report access errors, conflicts, or push failures. This rule is triggered by completed development work and does not require a background watcher.
