#!/usr/bin/env bash
set -eu
test "$GITHUB_ACTIONS" = true
test "$DATABASE_URL" = postgresql://crmtest@127.0.0.1:56423/workshop_year
test "$(ip -o link show | awk '{print $2}')" = 'lo:'
export JWT_SECRET="$(openssl rand -hex 32)"
export PGHOST=127.0.0.1 PGUSER=crmtest PGPORT=56423
cluster=$(mktemp -d)
initdb -U crmtest -D "$cluster" --locale=C --encoding=UTF8 --no-sync -A trust >/dev/null
pg_ctl -D "$cluster" -l "$cluster/log" -o "-p 56423 -h 127.0.0.1 -F -c jit=off -c synchronous_commit=off -k $cluster" -w start
trap 'pg_ctl -D "$cluster" -m fast -w stop' EXIT
createdb template_lab
DATABASE_URL=postgresql://crmtest@127.0.0.1:56423/template_lab node_modules/.bin/prisma db push --skip-generate
# db push does not install the lifecycle triggers used by CRM automation.
sed -n '/^CREATE FUNCTION crm_stage_clock()/,/^FOR EACH ROW EXECUTE FUNCTION crm_record_stage();/p' apps/api/prisma/migrations/20261229120000_crm_sales_workspace/migration.sql | psql -X -v ON_ERROR_STOP=1 template_lab
for db in workshop_year crm_disposable warehouse_os_appt_qa warehouse_workshop_qa; do createdb -T template_lab "$db"; done
printf 'DATABASE_URL=%s\n' "$DATABASE_URL" > apps/api/.env
export CRM_DISPOSABLE_TEST_URL=postgresql://crmtest@127.0.0.1:56423/crm_disposable
status=0
check(){
  label=$1; shift
  echo "::group::$label"
  if "$@" >"results/$label.log" 2>&1; then echo pass >"results/$label.status"; else echo fail >"results/$label.status"; status=1; fi
  tail -20 "results/$label.log"
  echo '::endgroup::'
}
check slice node tools/workshop-year/hosted.cjs slice
resetlab(){ dropdb workshop_year; createdb -T template_lab workshop_year; }
resetlab
check people node tools/workshop-year/hosted.cjs people
resetlab
check probes node tools/workshop-year/hosted.cjs probes
resetlab
check year node tools/workshop-year/hosted.cjs year &
yearpid=$!
jest(){ (cd apps/api && ../../node_modules/.bin/jest --runInBand --json --outputFile="../../results/$1.test.json" "${@:2}"); }
check appointments jest appointments --config test/qa/jest-appointments.json
check tracking jest tracking --config test/qa/jest-workshop.json
check postgres jest postgres --runTestsByPath src/hr/payroll-settlement.realdb.spec.ts src/crm/sales.realdb.spec.ts
check api jest api --testPathIgnorePatterns=realdb
check typecheck node_modules/.bin/tsc --noEmit -p apps/api/tsconfig.json
check engine bash -c 'cd packages/wood-engine && node --test --test-reporter=tap test/*.test.mjs'
check web bash -c 'cd apps/web && ../../node_modules/.bin/vitest run --maxWorkers=2 --reporter=json --outputFile=../../results/web.test.json'
wait "$yearpid"
test "$(cat results/year.status)" = pass || status=1
exit "$status"
