# Base44 Development Notes

- Run the app with `docker compose -f docker-compose.base44.yml up -d`.
- The Next.js development server is exposed on port 3000 and runs directly from the bind-mounted repository with polling enabled for hot reload.
- Verify locally with `curl -fsS http://localhost:3000/` and verify preview host acceptance with `curl -fsS -H 'Host: external-preview.example.com' http://localhost:3000/`.
- No external services, secrets, migrations, or seed steps are required.
