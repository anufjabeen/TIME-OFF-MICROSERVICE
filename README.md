================================================================================
TECHNICAL REQUIREMENTS DOCUMENT
Time-Off Microservice
ReadyOn Platform
================================================================================

1. EXECUTIVE SUMMARY
─────────────────────
The Time-Off Microservice manages employee time-off requests while maintaining 
balance integrity with the external HCM system (authoritative source). The system 
must handle:
- Real-time balance validation
- Asynchronous HCM synchronization
- Concurrent updates from multiple systems
- Eventual consistency between ReadyOn and HCM
- Comprehensive audit trail

2. PROBLEM STATEMENT
─────────────────────
ReadyOn's time-off module must sync with external HCM systems that also receive
updates from other sources (work anniversaries, policy changes, etc.). 

Constraints:
- HCM is the source of truth but not always immediately available
- HCM error handling may be unreliable; need client-side validation
- Balances are dimensional: employee + location + leave type
- Multiple systems can update HCM independently
- Employee needs instant feedback, but consistency is eventual

3. REQUIREMENTS
─────────────────

3.1 FUNCTIONAL REQUIREMENTS

FR-1: Balance Management
  - Cache balances locally per (employeeId, locationId, leaveType)
  - Fetch full balance corpus from HCM batch endpoint nightly
  - Perform real-time balance checks before request approval
  - Track last sync timestamp and detect stale data

FR-2: Request Lifecycle
  - States: PENDING → APPROVED → ACCEPTED (HCM) / REJECTED / WITHDRAWN
  - Support manager approval workflow
  - Asynchronous submission to HCM
  - Handle HCM acceptance/rejection with callback updates
  - Deduct balance on HCM acceptance

FR-3: HCM Integration
  - Query single balance: GET /api/hcm/balances/:empId/:locId/:leaveType
  - Batch sync: GET /api/hcm/balances (returns all employee balances)
  - Submit request: POST /api/hcm/requests (submits for deduction)
  - Listen for balance change events (webhook or polling)

FR-4: Validation
  - Verify balance before approval (defensive check)
  - Verify again during HCM submission
  - Flag requests when HCM rejects (insufficient balance)
  - Detect external balance changes (non-ReadyOn updates)

FR-5: Audit & Compliance
  - Log all balance reads and writes
  - Track sync events with timestamps and status
  - Maintain request history with approval chain
  - Reconciliation reports for finance/HR

3.2 NON-FUNCTIONAL REQUIREMENTS

NFR-1: Performance
  - Single balance check: <100ms (cached)
  - Full sync: run async, complete within 5 minutes
  - Batch endpoint: support 10,000+ employees

NFR-2: Reliability
  - Graceful HCM unavailability (cache-serve strategy)
  - Automatic retry on transient failures (exponential backoff)
  - Idempotent batch syncs (safe to re-run)

NFR-3: Security
  - Authenticate all requests (JWT tokens)
  - Authorize by role (employee, manager, HR, admin)
  - Encrypt sensitive data at rest
  - GDPR-compliant data retention (delete after 7 years)

NFR-4: Scalability
  - Support multi-tenant deployments (by customerId)
  - Handle 1000 concurrent requests/second
  - Horizontal scaling (stateless services)

4. ARCHITECTURE DESIGN
──────────────────────

4.1 Data Model

TimeOffBalance
  - id (UUID)
  - customerId (string) - tenant
  - employeeId (string)
  - locationId (string)
  - leaveType (string) - e.g., "ANNUAL", "SICK", "PERSONAL"
  - balance (decimal) - current balance
  - lastSyncedAt (timestamp) - when synced from HCM
  - externalId (string) - HCM system ID for audit
  - createdAt, updatedAt (timestamps)

TimeOffRequest
  - id (UUID)
  - customerId (string)
  - employeeId (string)
  - locationId (string)
  - leaveType (string)
  - startDate (date)
  - endDate (date)
  - numberOfDays (decimal)
  - status (enum: PENDING, APPROVED, SUBMITTED, ACCEPTED, REJECTED, WITHDRAWN)
  - approvedBy (string, optional) - manager ID
  - approvalNotes (text)
  - hcmRequestId (string, optional) - reference in HCM
  - hcmError (text, optional) - error from HCM rejection
  - balanceAtTime (decimal) - snapshot of balance when approved
  - createdAt, updatedAt (timestamps)

BalanceSyncEvent
  - id (UUID)
  - customerId (string)
  - syncType (enum: BATCH, INCREMENTAL, ON_DEMAND)
  - status (enum: STARTED, COMPLETED, FAILED)
  - recordsProcessed (int)
  - recordsSucceeded (int)
  - recordsFailed (int)
  - errorMessage (text, optional)
  - startedAt, completedAt (timestamps)

4.2 Service Architecture

┌─────────────────────────────┐
│   API Gateway / Controller    │ (NestJS)
├─────────────────────────────┤
│       Request Service         │ (Business Logic)
│       Balance Service         │ (Sync & Cache)
│       Approval Service        │ (Workflow)
│       Audit Service           │ (Logging)
├─────────────────────────────┤
│     HCM Integration Service   │ (External API Calls)
├─────────────────────────────┤
│  SQLite (SQLAlchemy/TypeORM)  │
├─────────────────────────────┤
│      HCM External System      │ (via REST API)
└─────────────────────────────┘

4.3 Request Lifecycle Flow

Employee Request
      ↓
[1] Validate balance (ReadyOn cache) ✓/✗
      ↓ (if valid)
[2] Create PENDING request
      ↓
Manager Approval
      ↓
[3] Set to APPROVED + snapshot balance
      ↓
[4] Async: Submit to HCM
      ↓
[5] HCM Response:
    - Success → Update to ACCEPTED, deduct balance
    - Failure → Update to REJECTED, keep balance intact
      ↓
[6] Audit log event

5. CHALLENGES & SOLUTIONS
─────────────────────────

Challenge 1: External Balance Updates
  Problem: HCM updated independently (work anniversary bonus), ReadyOn cache stale
  Solution:
    - Detect via timestamp comparison (balance.lastSyncedAt < now - 1 hour)
    - Implement webhook listener from HCM (best-case)
    - Fallback: Poll HCM every 5 minutes for critical employees
    - Flag requests as "validation required" if cache > 1 hour old

Challenge 2: Race Conditions
  Problem: Balance reduces between check and submission
  Scenario: Employee requests, balance verified. Before HCM submission, balance drops.
  Solution:
    - Store balanceAtTime snapshot during approval
    - On HCM rejection due to insufficient balance:
      * Fetch fresh balance from HCM
      * Compare against request amount
      * Notify manager if external deduction occurred
      * Allow override with documentation

Challenge 3: HCM API Reliability
  Problem: HCM unavailable, errors unreliable
  Solution:
    - Implement circuit breaker (fail fast after 3 failures)
    - Queue requests locally if HCM down
    - Retry with exponential backoff (1s, 2s, 4s, 8s)
    - Serve stale cache data with "outdated" flag
    - Alert on sync failure > 1 hour

Challenge 4: Idempotency
  Problem: Retries could double-deduct balance
  Solution:
    - Assign unique requestId in ReadyOn
    - Send requestId to HCM
    - HCM rejects duplicate submissions (idempotency key)
    - Track HCM TX IDs to prevent re-processing

Challenge 5: Dimensional Data Complexity
  Problem: Balances vary by employee, location, leave type
  Solution:
    - Composite keys in DB: (customerId, employeeId, locationId, leaveType)
    - Index for fast lookups
    - Validate leave types against company policy during request
    - Fail early if invalid combination

6. API ENDPOINTS
────────────────

6.1 Balance Endpoints

GET /api/balances/:employeeId/:locationId
  Purpose: Get all balances for an employee at a location
  Response: { ANNUAL: 5, SICK: 3, PERSONAL: 2 }
  Errors: 404 if employee not found

POST /api/balances/sync
  Purpose: Trigger manual full sync from HCM
  Auth: Admin only
  Response: { syncEventId, recordsProcessed }

GET /api/balances/sync/:syncEventId
  Purpose: Check sync progress
  Response: { status, recordsProcessed, errno }

6.2 Request Endpoints

POST /api/requests
  Body: {
    employeeId, locationId, leaveType,
    startDate, endDate, numberOfDays,
    notes (optional)
  }
  Response: { requestId, status: PENDING, balance }
  Validation: Check balance, leave type validity

GET /api/requests/:requestId
  Response: Full request with status, audit trail

PATCH /api/requests/:requestId/approve
  Body: { approverComments (optional) }
  Auth: Manager role
  Response: { status: APPROVED, balanceAtApproval }
  Triggers: Async HCM submission

PATCH /api/requests/:requestId/withdraw
  Auth: Employee or Manager
  Response: { status: WITHDRAWN }
  Effect: Refund balance if already deducted

GET /api/requests?employeeId=X&status=ACCEPTED
  Purpose: Search/filter requests
  Pagination: limit, offset

6.3 Admin Endpoints

GET /api/sync-events
  Purpose: View all sync attempts
  Response: List of BalanceSyncEvent records

POST /api/reconciliation/detect-anomalies
  Purpose: Find inconsistencies between ReadyOn ↔ HCM
  Response: { discrepancies: [...] }

7. TECHNOLOGIES & STACK
────────────────────────
- Language: JavaScript (Node.js 18+)
- Framework: NestJS 10
- Database: SQLite with TypeORM
- Testing: Jest (unit + integration + e2e)
- Mock HCM: Express.js server
- Container: Docker (optional, but provide Dockerfile)
- Logging: Winston
- Validation: class-validator

8. TESTING STRATEGY
────────────────────

8.1 Unit Tests
  - Service business logic (50+ tests)
  - Validation rules
  - Balance calculation accuracy
  - Error handling paths

8.2 Integration Tests
  - Service-to-service communication
  - Database operations
  - Transaction rollback on errors
  - Cache invalidation

8.3 E2E Tests
  - Complete request lifecycle
  - Approval workflow
  - HCM sync scenarios:
    * Successful sync
    * HCM timeout
    * External balance change detection
    * Race condition handling
  - Concurrent request scenarios
  - Reconciliation detection

8.4 Mock HCM Server
  - Implements all required endpoints
  - Simulates: success, errors, timeouts, external updates
  - State management (can modify balances, reject requests)

Coverage Target: >85% code coverage

9. DEPLOYMENT & OPERATIONS
────────────────────────────
- Database: SQLite for MVP, upgrade to PostgreSQL for prod
- Scheduler: Node-cron for nightly batch syncs
- Monitoring: Prometheus metrics for balance mismatches
- Alerting: Email/Slack on sync failures, anomalies
- Backup: Daily backup of SQLite to S3

10. ASSUMPTIONS
────────────────
- HCM provides REST API (not SOAP/EDI)
- Employees identified by ID (not email)
- Locations are organizational units
- All times in UTC
- No time zone calculations needed
- Single currency (no conversion)

11. RISKS & MITIGATION
───────────────────────
Risk 1: HCM outages
  Mitigation: Cache strategy, queue local requests, SLA monitoring

Risk 2: Balance drift over time
  Mitigation: Weekly reconciliation reports, manual override capability

Risk 3: Concurrent approval of same request
  Mitigation: Database locks during approval, optimistic version checking

Risk 4: Large batch syncs (10k+ employees)
  Mitigation: Stream processing, pagination, background job queues

12. SUCCESS METRICS
─────────────────────
- Request approval latency: <5 seconds
- Batch sync completion: <5 minutes for 10k employees
- Cache hit rate: >95%
- Balance sync accuracy: 100% (zero discrepancies in weekly audit)
- System uptime: 99.9%
- Time to detect anomalies: <1 hour

13. FUTURE ENHANCEMENTS
───────────────────────
- GraphQL API as alternative to REST
- Request templates (recurring time off)
- Calendar integration (block dates in Google Calendar)
- Approval automation (ML-based decision)
- Multi-level approval workflows
- Integration with payroll for accrual calculations
- Mobile app for on-the-go approvals

14. TEST COVERAGE
───────────────────────
File	% Stmts	% Branch	% Funcs	% Lines	Uncovered Line #s
All files	33.94	32.75	27.5	33.99	
src	0	0	0	0	
app.controller.ts	0	100	0	0	1-7
app.module.ts	0	0	100	0	1-28
main.ts	0	0	0	0	1-34
src/database/entities	64.06	33.33	33.33	63.79	
balance-sync-event.entity.ts	0	0	0	0	1-48
time-off-balance.entity.ts	100	100	100	100	
time-off-request.entity.ts	100	100	100	100	
src/modules/balance	61.03	70	57.14	63.38	
balance.controller.ts	0	100	0	0	1-23
balance.module.ts	0	100	100	0	1-14
balance.service.ts	82.45	70	80	81.81	96,115-130,149,161-162
src/modules/hcm	11.62	0	0	7.69	
hcm.module.ts	0	100	100	0	1-8
hcm.service.ts	13.15	0	0	8.33	6-78
src/modules/request	45.45	27.27	37.5	45.61	
request.controller.ts	0	100	0	0	1-42
request.module.ts	0	100	100	0	1-15
request.service.ts	63.21	27.27	60	61.9	41,71,75,101,112-122,128,149-157,168-203
src/modules/request/dto	0	100	100	0	
approve-request.dto.ts	0	100	100	0	1-6
create-request.dto.ts	0	100	100	0	1-18
src/modules/sync	0	0	0	0	
sync.controller.ts	0	100	0	0	1-14
sync.module.ts	0	100	100	0	1-15
sync.service.ts	0	0	0	0	1-107
-------------------------------	---------	----------	---------	---------	------------------------------------------
Test Suites: 2 passed, 2 total
Tests: 12 passed, 12 total
Snapshots: 0 total
Time: 4.496 s
Ran all test suites.