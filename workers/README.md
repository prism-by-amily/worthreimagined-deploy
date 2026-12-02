# Worth background processing

Reserved boundary for a separate TypeScript worker for forecasts, deadline alerts and exports.
No jobs are scheduled or executed in the initial scaffold.

Choose the queue/runtime with deployment hosting. Jobs must be idempotent, carry verified
organisation context, enforce the same permissions and safety rules as web services, and
support retries and observability. Do not run persistent polling loops inside Next.js route handlers.
