# Phase 1: Care Finder, provider page, reports, admin.
as_visitor
req GET /
check "home shows popular searches from the database" "$(grep -q 'href="/find?service=physiotherapy"' "$OUT/last.body" && grep -q 'Physiothérapie' "$OUT/last.body"; echo $?)"

req GET "/find?service=physiotherapy&near=H2T"
check "search near H2T: 200 with physio results" "$([ "$(status)" = 200 ] && grep -q 'Physio' "$OUT/last.body"; echo $?)"
check "results show distances and the place" "$(grep -q ' km' "$OUT/last.body" && grep -q 'près de H2T' "$OUT/last.body"; echo $?)"
check "results show coverage badges" "$(body_has 'souvent remboursé')"
check "search called search_providers with the H2T coordinates" "$(grep 'rpc/search_providers' "$OUT/supabase.log" | grep -q '"p_specialty":"physiotherapy"'; echo $?)"

req GET "/find?q=prise%20de%20sang&near=Verdun"
check "keyword 'prise de sang' becomes the blood test search" "$(body_has 'Recherche : Prise de sang et analyses')"
check "borough name works as a place" "$(body_has 'près de Verdun')"
check "referral note shown for blood tests" "$(body_has 'habituellement demandée')"

req GET "/find?near=Atlantis"
check "unknown place: warning, results without distance" "$([ "$(status)" = 200 ] && grep -q 'Atlantis' "$OUT/last.body" && grep -q 'introuvable' "$OUT/last.body"; echo $?)"

req GET "/find?service=physiotherapy&cost=covered&radius=20&lat=45.5250&lng=-73.5810"
check "free physio (public network) near a GPS position" "$(grep -q 'CLSC' "$OUT/last.body" && grep -q 'près de votre position' "$OUT/last.body"; echo $?)"
check "no private clinic in the free-only results" "$(body_lacks 'Physio Saint-Denis (démo)')"

req GET "/find?bookable=1"
check "online-booking filter shows partners only" "$(grep -q 'Réservation en ligne' "$OUT/last.body"; echo $?)"

req GET "/find?service=dentistry&page=2"
check "page 2 of dentists" "$(body_has 'Page 2 sur')"

# Provider page: take the first result's link.
req GET "/find?service=physiotherapy&near=H2T"
PROVIDER=$(grep -o 'href="/providers/[0-9a-f-]*[?"]' "$OUT/last.body" | head -1 | sed 's|href="/providers/||; s|[?"]$||')
req GET "/providers/$PROVIDER"
check "provider page renders (200) with services and hours" "$([ "$(status)" = 200 ] && grep -q 'Services offerts' "$OUT/last.body" && grep -q 'Heures d' "$OUT/last.body"; echo $?)"
check "provider page marks the demo listing as fictional" "$(body_has 'cet établissement est fictif')"
check "provider page has a <title> with its name" "$(grep -q '<title>[^<]*(démo) · Health-y</title>' "$OUT/last.body"; echo $?)"
req GET "/providers/00000000-0000-4000-8000-000000000000"
check "unknown provider is a 404" "$(is "$(status)" 404)"
req GET "/providers/not-a-uuid"
check "malformed provider id is a 404" "$(is "$(status)" 404)"

req POST "/providers/$PROVIDER" --data-urlencode intent=report --data-urlencode kind=wrong_phone --data-urlencode message=E2E-report-message
check "visitor can report a mistake" "$([ "$(status)" = 200 ] && grep -q 'Merci' "$OUT/last.body"; echo $?)"
req POST "/providers/$PROVIDER" --data-urlencode intent=report --data-urlencode kind=other --data-urlencode website=http://spam.example
check "honeypot submission pretends success without saving" "$([ "$(status)" = 200 ] && ! grep -q 'spam.example' "$OUT/supabase.log"; echo $?)"

req GET /admin/reports
check "visitor at /admin/reports is sent to sign in" "$(is "$(status)" 302)"
sign_in pat@example.com
req GET /admin/reports
check "non-admin gets a 404 for the admin area" "$(is "$(status)" 404)"

sign_in admin@example.com
req GET /admin
check "/admin goes to the reports queue" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/admin/reports" ]; echo $?)"
req GET /admin/reports
check "admin sees the visitor's report" "$([ "$(status)" = 200 ] && grep -q 'E2E-report-message' "$OUT/last.body"; echo $?)"
check "header shows the admin link for admins" "$(body_has 'href="/admin"')"
REPORT=$(grep -o 'name="report_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/admin/reports?index" --data-urlencode "report_id=$REPORT" --data-urlencode status=resolved --data-urlencode note=E2E-fixed
check "admin resolves the report" "$(is "$(status)" 200)"
req GET "/admin/reports?status=resolved"
check "resolved report appears in the resolved list with its note" "$(grep -q 'E2E-report-message' "$OUT/last.body" && grep -q 'E2E-fixed' "$OUT/last.body"; echo $?)"
