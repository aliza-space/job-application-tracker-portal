# Technical Project Documentation

This directory is the technical reference for the **Job Application Tracker Portal**. It covers system architecture, end-to-end data flow, module responsibilities, interview preparation questions and answers, and chronological implementation/verification records.

> **Current Status:** Full-stack monorepo implemented across frontend (`apps/web`), REST API and BullMQ worker (`apps/api`), shared contracts (`packages/shared`), and local Docker infrastructure (`infra/docker-compose.yml`). The `apps/nlp` workspace and `Document` schema model remain intentionally reserved for future phases.

## Documentation Index

| File | Purpose | Audience |
| :--- | :--- | :--- |
| [01_architecture.md](./01_architecture.md) | Monorepo layout, system topology, verified tech stack, and architectural decision log | Engineers & Managers |
| [02_data_flow.md](./02_data_flow.md) | End-to-end request lifecycle, stage transition transactions, company resolution, and reminder crash-recovery state machine | Backend & Systems Engineers |
| [03_modules.md](./03_modules.md) | Complete module-by-module breakdown for `@tracker/shared`, `apps/api`, and `apps/web` | Full-Stack Developers |
| [04_interview_qa.md](./04_interview_qa.md) | Comprehensive interview preparation guide covering architecture, distributed reminders, security, trade-offs, and honest ML/dataset scope | Interview Preparation |
| [05_execution_log.md](./05_execution_log.md) | Chronological log of all implementation steps, bug fixes, infrastructure checks, and verified test runs | Reviewers & Maintainers |
