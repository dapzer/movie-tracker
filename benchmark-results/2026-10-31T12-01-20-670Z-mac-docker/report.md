# Build benchmark: mac-docker

- Status: success
- Runtime: docker
- OS: Linux linux 7.2.12-orbstack-00394-gbecdd6130068 (arm64)
- CPU: unknown, 18 logical cores
- Memory: 15.662 GiB
- Node.js: v24.13.0
- pnpm: 10.29.1
- Git commit: unknown
- Measured runs per target: 3
- Warmup: yes

Only build time is measured. Dependency installation and output cleanup are excluded.
Turbo cache is bypassed and build outputs are removed before every run.

| Target | Runs (s) | Min (s) | Median (s) | Mean (s) | Max (s) |
| --- | --- | ---: | ---: | ---: | ---: |
| backend | 14.011, 13.458, 13.872 | 13.458 | 13.872 | 13.780 | 14.011 |
| frontend | 34.609, 34.223, 34.310 | 34.223 | 34.310 | 34.381 | 34.609 |
