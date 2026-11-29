# P2 sandbox mask scan — 2026-11-29

**Verdict: PASS for this focused implementation.** Pre-task HEAD `97bed484a18417421bc911b8857b7541e0fa9b72`; implementation and this report remain uncommitted for the phase runner. Root and agent-core manifests remain `0.14.0`. P1's source-bound PASS and its earlier sandbox-environment failure remain unchanged.

## Change and confinement

The Linux launcher now caches each directory's private masks and child directories by device, inode, nanosecond ctime and mtime. Every call stats every previously visible directory, rescans changed directories, and constructs a fresh bubblewrap namespace and mounts. A new file, directory, symlink or replacement changes the containing directory metadata; changed private entries are remasked or rejected before launch. Root replacement, policy change and scan failure cannot reuse the former plan. Work's 100,000-entry ceiling remains for ordinary tree entries, with a separate 100,000-directory ceiling under copied `node_modules`. Ordinary dependency files are examined for private names but do not consume the ordinary entry budget; `ExecutionWorkspace.create` separately bounds copied dependency bytes at 2 GiB. No executable, namespace, read-only mount, socket, output or command timeout policy changed. Direct and Isolated calls use the same launcher.

The real sandbox test proves `.git`, `.dope`, `.env`, `secret.txt` and `node_modules/credentials.json` contents remain unavailable after a command creates the latter three between calls. The scanner test covers a protected dependency file, nested protected name, replacement with a symlink, protected-file symlink rejection, and replacement of the workspace root. The existing broker tests cover denied private reads, symlink escape, cancellation, source drift in both Direct and Isolated Find, and no canonical mutation; the new broker read assertion checks private names created after an earlier read. The preflight verifies outside writes and socket creation remain denied. An unavailable `bwrap` or `unshare` fails closed.

## Same-machine measurement

On one disposable `/tmp` project with 3,000 ordinary dependency files, one protected dependency file, `.git`, `.dope` and `public.txt`, the same nine sandboxed read/list/find-style Python calls were run sequentially against the pre-task HEAD launcher (transpiled from `git show HEAD:packages/agent-core/src/node/local-tool-sandbox.ts`) and then the changed launcher. `fs.promises.readdir` counted returned entries; wall time includes process launch. Results from the final run:

| Launcher | Calls | Entry walks | Elapsed |
| --- | ---: | ---: | ---: |
| HEAD | 9 | 27,054 | 318 ms |
| Changed | 9 | 3,006 | 262 ms |

The reduction is for this fixture and machine; sandbox startup still dominates small calls. A separate injected enumeration supplied 100,001 ordinary dependency entries plus a protected name without creating a huge checked-in tree: the first scan accepted and masked it, the unchanged second scan walked zero entries, and an unrelated approved read launched successfully against the physical fixture. Real 100,000-file dependency startup time, very large numbers of dependency directories, adversarial concurrent filesystem mutation during namespace construction, and native Electron behavior were not measured here.

## Validation

- `corepack yarn workspace @dope/agent-core build`: PASS. Only affected package output rebuilt.
- Focused six-file sandbox/broker/isolated/find/repository suite: 18 PASS, 1 test setup failure. The added broker assertion initially used a parser helper that rejects private paths before calling the broker; no sandbox exposure occurred. The assertion was corrected to pass the untrusted request directly.
- Corrected `node --test --test-isolation=none test/unit/local-tool-broker-read.test.ts`: 2/2 PASS.
- Final `node --test --test-isolation=none test/unit/local-tool-sandbox.test.ts`: 5/5 PASS.
- `git diff --check`: PASS. No full aggregate, browser, live model, Work Run, version change, Gate change, or commit.

The source-bound changed files are `packages/agent-core/src/node/local-tool-sandbox.ts` (SHA-256 `c9413fdb81e2951f17bd6d5e5c005a594fe805285d26394caeff6a039bc1806e`), `test/unit/local-tool-sandbox.test.ts` (`a86f371eb771c61ab30c814a2bb6c594a69d336021221de9064664ec30e96285`), and `test/unit/local-tool-broker-read.test.ts` (`d76a0b0ff724dfdc298152cf38578201897ecad9cf71bf6d6c8397fe3013031f`). The rebuilt sandbox JS is `df858d6ada3bb34d85b40a109b1edff2a58071504c567d4beb24e731700c49de`. The runner owns the implementation commit and resulting identity.
