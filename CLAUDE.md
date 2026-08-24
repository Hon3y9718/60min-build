## Project
Multi doc intelligence workbench.
Upload docs, ask question and get traceable findings from docs.
Example Instructions

Compare the information across all uploaded documents.
Identify inconsistencies between the application form and supporting documents.
Extract key dates, obligations, financial values, and missing information.
Compare the financial position of the companies represented in the documents.
Highlight discrepancies in names, addresses, licence details, or revenue figures.

Doc Support - PDF and CSV

Output should be presented as one or more of the following:

Structured comparison table
Consolidated summary
List of discrepancies
Missing-information report
Key-value extraction
Clear indication of which document supports each finding
Ability for the user to copy the generated output
Graceful handling of unsupported, unreadable, or invalid documents

## Tech Stack
- Backend - Node/Express, Typescript
- DB - SQLite
- Frontend - React, Vite with Typescript
- Test - vitetest

## Rules
- Never merge multiple documents into 1 prompt, keep boundary between each doc.
- Every finding must point to a document it came from.
- Keep facts from docs and prompt outputs separate
- Always maintain file paths yourself. Don't trust user provided file paths or names
- Never commit to git. Once each task is completed intimate me.
- Keep a tasks.md file with all planned tasks and keep updating it on what is done. Divide tasks into backend and frontend tasks. Complete as much possible on the backend first then jump onto frontend
- this is a monorepo style, backend code goes into backend folder and frontend goes into frontend. Keep clear boundary
- Make a readme.md which contains each of following -

1. Architecture
2. Assumptions
3. Completed functionality
4. Known limitations
5. Security considerations
6. How the solution would be productionised
7. At least one meaningful automated test
8. Clear commit history 

- Keep 1 document where all the APIs are maintained with its curl and explaination of what it does.
- We are timed to 40 mins so ask only required question and keep finishing tasks one after another after plan is confirmed
