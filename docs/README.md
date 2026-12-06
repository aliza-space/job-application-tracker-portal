# Technical Project Documentation

This folder is the single source of truth for all technical documentation of the project. Every architectural decision, data pipeline stage, module specification, dataset profile, model learning detail, and execution/validation record is maintained exclusively inside this directory as implementation progresses.

> **Status:** Steps 1–5 implemented (Monorepo Foundation, Prisma Schema, NestJS Auth + Core APIs, BullMQ/Redis Worker + ICS + Mail, Complete Next.js 14 Frontend + Phase 12 Reliability Fixes).

## Documentation Index

| File | Purpose | Status |
| :--- | :--- | :--- |
| [01_architecture.md](./01_architecture.md) | System architecture, component topology, tech stack, and design decisions | Updated (Steps 1–5) |
| [02_data_flow.md](./02_data_flow.md) | End-to-end data flow, transformations, schemas, and pipeline stages | Updated (Steps 1–5) |
| [03_modules.md](./03_modules.md) | Module-by-module specifications, interfaces, and internal mechanics | Updated (Steps 1–5) |
| [04_dataset.md](./04_dataset.md) | Dataset sources, schema, splits, preprocessing, and statistics | Template Ready |
| [05_model_learning.md](./05_model_learning.md) | Model architecture, training objective, optimization, and evaluation | Template Ready |
| [06_execution_log.md](./06_execution_log.md) | Chronological log of implemented steps and validation evidence | Active Log |

## Maintenance & Reporting Protocol

For every implementation step going forward:
1. Update the relevant technical file(s) inside `docs/` with exact file paths, symbol names, configurations, and observed behaviors.
2. Record the step, verification method, and pass/fail results in [06_execution_log.md](./06_execution_log.md).
3. Provide a concise report summarizing what was implemented and the exact checks/steps required to validate correctness.
