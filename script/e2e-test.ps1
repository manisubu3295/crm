
$ErrorActionPreference = "SilentlyContinue"
$ProgressPreference    = "SilentlyContinue"

$body0 = @{username="admin";password=$env:ADMIN_PASSWORD} | ConvertTo-Json
$H0    = @{"Content-Type"="application/json";"X-Tenant"="aadhirai"}
$login = Invoke-RestMethod -Uri "http://localhost:3000/api/auth/login" -Method POST -Body $body0 -Headers $H0 -TimeoutSec 10
if (-not $login.ok) { Write-Host "LOGIN FAILED"; exit 1 }

$T   = $login.token
$uid = $login.user.id
$H   = @{"Authorization"="Bearer $T";"X-Tenant"="aadhirai";"Content-Type"="application/json"}
$b   = "http://localhost:3000"
$pass = 0; $fail = 0
$log  = [System.Collections.Generic.List[string]]::new()

function Hit($lbl,$meth,$path,$bod=$null){
    try {
        $pm = @{Uri="$b$path";Method=$meth;Headers=$H;TimeoutSec=10;ErrorAction="Stop"}
        if($bod){ $pm.Body = $bod | ConvertTo-Json -Depth 5 }
        $res = Invoke-RestMethod @pm
        $script:pass++
        $script:log.Add("PASS  $lbl")
        return $res
    } catch {
        $script:fail++
        $msg = ($_.Exception.Message -replace "`r`n"," " -replace "`n"," ")
        if($msg.Length -gt 120){ $msg = $msg.Substring(0,120) }
        $script:log.Add("FAIL  $lbl  [$msg]")
        return $null
    }
}

# AUTH
Hit "GET  /api/auth/me"            GET   "/api/auth/me"               | Out-Null
Hit "PATCH /api/auth/profile"      PATCH "/api/auth/profile" @{fullName="System Admin"} | Out-Null

# LEADS
Hit "GET  /api/leads"              GET   "/api/leads?limit=5"         | Out-Null
$nl  = Hit "POST /api/leads"       POST  "/api/leads" @{fullName="E2E Lead";phone="9900000099";email="e2e@test.com";source="website";stage="new"}
$lid = if($nl){ $nl.data.lead.id } else { "" }
if($lid){
    Hit "GET  /api/leads/:id"      GET   "/api/leads/$lid"            | Out-Null
    Hit "PATCH /api/leads/:id"     PATCH "/api/leads/$lid" @{stage="contacted"} | Out-Null
}

# TASKS
Hit "GET  /api/tasks"              GET   "/api/tasks"                 | Out-Null
Hit "GET  /api/tasks/today-sum"    GET   "/api/tasks/today-summary"   | Out-Null
$nt = $null
if($lid){
    $nt = Hit "POST /api/tasks"    POST  "/api/tasks" @{leadId=$lid;assignedTo=$uid;title="E2E Task";taskType="call";priority="high";dueAt="2026-06-01T10:00:00Z"}
}
if($nt){
    $tid = $nt.data.id
    Hit "PATCH /api/tasks/:id"     PATCH "/api/tasks/$tid" @{status="done"} | Out-Null
    Hit "DELETE /api/tasks/:id"    DELETE "/api/tasks/$tid"                  | Out-Null
}

# DEMOS
Hit "GET  /api/demos"              GET   "/api/demos"                 | Out-Null
Hit "GET  /api/demos/stats"        GET   "/api/demos/stats"           | Out-Null
$nd = $null
if($lid){
    $nd = Hit "POST /api/demos"    POST  "/api/demos" @{lead_id=$lid;scheduled_at="2026-06-10T11:00:00Z";mode="online";notes="E2E"}
}
if($nd){ Hit "PATCH /api/demos/:id" PATCH "/api/demos/$($nd.data.id)" @{status="completed"} | Out-Null }

# COURSES
Hit "GET  /api/admin/courses"      GET   "/api/admin/courses"         | Out-Null
$nc  = Hit "POST /api/admin/courses" POST "/api/admin/courses" @{name="E2E Course";description="Test course";duration="8 weeks";fee=15000}
$cid = if($nc){ $nc.data.id } else { "" }

# BATCHES
Hit "GET  /api/batches"            GET   "/api/batches"               | Out-Null
$nb = $null
if($cid){
    $nb = Hit "POST /api/batches"  POST  "/api/batches" @{course_id=$cid;name="E2EBatch";mode="offline";start_date="2026-06-01";end_date="2026-08-31";capacity=20}
}

# STUDENTS
Hit "GET  /api/students"           GET   "/api/students?limit=5"      | Out-Null

# ATTENDANCE
Hit "GET  /api/attendance/certs"   GET   "/api/attendance/certificates/list" | Out-Null

# PAYMENTS
Hit "GET  /api/payments/stats"     GET   "/api/payments/stats"        | Out-Null
Hit "GET  /api/payments"           GET   "/api/payments?limit=5"      | Out-Null

# QUOTATIONS
Hit "GET  /api/quotations"         GET   "/api/quotations"            | Out-Null

# COMPANIES
Hit "GET  /api/companies"          GET   "/api/companies"             | Out-Null

# PLACEMENTS
Hit "GET  /api/placements"         GET   "/api/placements"            | Out-Null

# COMMS / TEMPLATES / MESSAGING
Hit "GET  /api/comms/templates"    GET   "/api/comms/templates"       | Out-Null
Hit "GET  /api/campaigns"          GET   "/api/campaigns"             | Out-Null
Hit "GET  /api/broadcasts"         GET   "/api/broadcasts"            | Out-Null
Hit "GET  /api/comms/inbox"        GET   "/api/comms/inbox?limit=5"   | Out-Null
if($lid){
    Hit "POST /api/comms/send"     POST  "/api/comms/send" @{leadId=$lid;channel="whatsapp";body="E2E test ping"} | Out-Null
}

# NPS
Hit "GET  /api/nps"                GET   "/api/nps"                   | Out-Null
Hit "GET  /api/nps/stats"          GET   "/api/nps/stats"             | Out-Null

# WEB ENQUIRIES
Hit "GET  /api/enquiries"          GET   "/api/enquiries"             | Out-Null

# REPORTS
Hit "GET  /api/reports/funnel"     GET   "/api/reports/funnel"        | Out-Null
Hit "GET  /api/reports/counsellor" GET   "/api/reports/counsellor"    | Out-Null

# LEADERBOARD
Hit "GET  /api/targets/leaderboard" GET  "/api/targets/leaderboard"   | Out-Null

# PIPELINE
Hit "GET  /api/pipeline/insights"  GET   "/api/pipeline/insights"     | Out-Null

# ADMIN
Hit "GET  /api/admin/users"        GET   "/api/admin/users"           | Out-Null

# ACTIVITIES
Hit "GET  /api/activities"         GET   "/api/activities?limit=5"    | Out-Null

# AUTOMATION
Hit "GET  /api/automation/rules"   GET   "/api/automation/rules"      | Out-Null

# OUTPUT
$log | ForEach-Object { Write-Host $_ }
Write-Host ""
Write-Host "================================"
Write-Host "  TOTAL $($pass+$fail)  |  PASS $pass  |  FAIL $fail"
Write-Host "================================"
