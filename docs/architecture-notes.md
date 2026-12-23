# Architecture Notes

Separate tenant boundaries, relay processing, persistence, and billing concerns. Every tenant-scoped query should make its scope explicit and have regression coverage.
