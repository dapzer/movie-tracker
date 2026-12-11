# Build benchmark: mac

- Status: success
- Runtime: local
- OS: Darwin darwin 27.0.0 (arm64)
- CPU: Apple M5 Pro, 18 logical cores
- Memory: 48 GiB
- Node.js: v26.13.0
- pnpm: 10.29.1
- Git commit: 6ddca5b7c4758150e80911aa760a6c02e4d766aa
- Measured runs per target: 3
- Warmup: yes

Only build time is measured. Dependency installation and output cleanup are excluded.
Turbo cache is bypassed and build outputs are removed before every run.

| Target | Runs (s) | Min (s) | Median (s) | Mean (s) | Max (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| backend | 15.462, 14.925, 14.953 | 14.925 | 14.953 | 15.113 | 15.462 |
| frontend | 34.732, 32.929, 31.949 | 31.949 | 32.929 | 33.203 | 34.732 |
