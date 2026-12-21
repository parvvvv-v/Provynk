# Provynk — The Global Expertise & Talent Network

**Live site:** [www.provynk.com](https://www.provynk.com)

> Enterprise tech talent, matched with the teams that need it.

Provynk is a global network for **SAP and enterprise technology professionals**, the **employers** who hire them, and the **consultancies** who evaluate them. It brings experienced professionals, niche specialists, consulting partners and organisations onto one collaborative platform, so the right expertise reaches the right opportunity.

Built on a strong SAP and enterprise-transformation foundation, the network extends across business applications, cloud, data & analytics, AI, cybersecurity, infrastructure and emerging technologies.

---

## Table of Contents

- [Features](#features)
- [Account Types](#account-types)
- [Tech Stack](#tech-stack)
- [Project Structure](#projecr-structure)
- [Contact](#contact)

---

## Features

### For Candidates / Consultants
- Build a rich profile: headline, roles, hard and soft skills, experience, education, certifications, availability
- **Resume upload with ATS score**: CV is parsed (PDF) and scored, with skills auto-detected
- Profile-strength meter and tips to rank higher in employer searches
- Search jobs by role, hard skill, soft skill, location, job type and industry
- One-click apply and application tracking (Applied → Screened → Interview → Offer / Rejected)
- Control visibility to employers

### For Employers
- Post, edit and manage job openings
- Hiring funnel and applicant pipeline dashboard
- Search the talent pool by skill, role, industry, experience and ATS score
- Shortlist candidates and manage company details

### For Consultancies / Groups
- Create groups and invite colleagues by email
- Search individuals and companies as a team
- Shared shortlist with notes
- **Team analysis**: scans member CVs and produces a member sheet, skill matrix, seniority and education breakdown, and a required-skills check (export-ready via spreadsheet support)

### Platform
- Email/password and email-link authentication with email verification and password reset
- Role-aware navigation and dashboards
- Services, Hire, Our Team, Contact and SAP Blog sections
- Live **Newsroom** (AI, GCC in India, IT news)
- Responsive, single-page experience with hash-based routing

---

## Account Types

| Account | Who it's for | What they do |
|---|---|---|
| **Candidate** | SAP / enterprise tech professionals | Showcase skills, get an ATS score, find and apply to jobs |
| **Employer** | Companies, consultancies, staffing agencies | Post roles, review applicants, search talent |
| **Group** | Consultancies and firms | Evaluate talent together with a shared shortlist and team analytics |

---

## Tech Stack

- **Frontend:** Vanilla HTML, CSS and JavaScript (ES modules) in a single-page app, no build step
- **Backend as a service:** [Firebase](https://firebase.google.com/) Authentication and Cloud Firestore (v10.12.2)
- **Libraries (via CDN):**
  - [PDF.js](https://mozilla.github.io/pdf.js/) 3.11.174, resume parsing
  - [Chart.js](https://www.chartjs.org/) 4.4.1, dashboards and analytics
  - [SheetJS (xlsx)](https://sheetjs.com/) 0.18.5, spreadsheet import/export
- **Fonts:** Plus Jakarta Sans, Sora, Newsreader, DM Mono (Google Fonts)
- **Optional integrations:** EmailJS for group invitation emails; external ATS analysis API with a built-in local fallback scorer

---

## Project Structure

```
.
├── index.html      # Entire application (markup, styles, and scripts)
└── README.md
```

The whole app lives in `index.html`. Routing is hash-based (`#/jobs`, `#/profile`, and so on), so it works on any static host.

---


## Contact

- **Website:** [www.provynk.com](https://www.provynk.com)
- **Issues:** use the GitHub Issues tab for bugs and feature requests
