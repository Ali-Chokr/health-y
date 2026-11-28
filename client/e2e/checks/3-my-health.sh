# Phase 3: My Health.
sign_in pat@example.com
req GET /me
check "/me overview renders with today's section" "$([ "$(status)" = 200 ] && grep -q "Aujourd" "$OUT/last.body"; echo $?)"
check "header shows the unread notification count" "$(grep -q 'notification non lue' "$OUT/last.body"; echo $?)"

req GET /me/prescriptions
MED=$(grep -o '<option value="[0-9a-f-]\{36\}">Metformin' "$OUT/last.body" | head -1 | sed 's|<option value="||; s|">.*||')
check "prescription form lists medications" "$([ -n "$MED" ]; echo $?)"
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode "medication_id=$MED" --data-urlencode dosage=500 --data-urlencode unit=mg --data-urlencode dose_times=08:00 --data-urlencode dose_times=20:00 --data-urlencode dose_times= --data-urlencode start_date=2026-11-01 --data-urlencode "supply_end_date=$(date -d '+4 days' +%F)"
check "add a medication from the list" "$([ "$(status)" = 200 ] && grep -q 'Médicament enregistré' "$OUT/last.body" && grep -q 'Prises : 08:00, 20:00' "$OUT/last.body"; echo $?)"
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode medication_id=other --data-urlencode "medication_name=Vitamine D" --data-urlencode dosage=1000 --data-urlencode unit=IU --data-urlencode dose_times=09:00 --data-urlencode start_date=2026-11-01
check "add a medication that is not in the list" "$(grep -q 'Vitamine D' "$OUT/last.body"; echo $?)"
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode medication_id=other --data-urlencode dosage=1 --data-urlencode unit=mg --data-urlencode start_date=2026-11-01
check "missing name and dose times: 400, fields flagged" "$([ "$(status)" = 400 ] && grep -q 'Vérifiez les champs indiqués' "$OUT/last.body"; echo $?)"

req GET /me
check "today's doses appear on the overview" "$(grep -q 'Metformin' "$OUT/last.body" && grep -q 'Vitamine D' "$OUT/last.body"; echo $?)"
RX=$(grep -o 'name="prescription_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
SLOT=$(grep -o 'name="scheduled_for" value="[^"]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/me?index" --data-urlencode "prescription_id=$RX" --data-urlencode "scheduled_for=$SLOT" --data-urlencode status=taken
check "log a dose as taken" "$(is "$(status)" 200)"
req GET /me
check "the dose now shows as taken" "$(grep -q '>Prise<' "$OUT/last.body"; echo $?)"
check "running-low alert for a supply ending within a week" "$(body_has 'Il vous reste peu de Metformin')"

req GET /me/prescriptions
EDIT=$(grep -o 'href="/me/prescriptions/[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|href="||; s|"||')
req GET "$EDIT"
check "edit page loads with the current values (newest first: Vitamine D at 09:00)" "$([ "$(status)" = 200 ] && grep -q 'value="09:00"' "$OUT/last.body" && grep -q 'Vitamine D' "$OUT/last.body"; echo $?)"
req POST "$EDIT" --data-urlencode intent=update --data-urlencode medication_id=other --data-urlencode "medication_name=Vitamine D3" --data-urlencode dosage=2000 --data-urlencode unit=IU --data-urlencode dose_times=09:00 --data-urlencode start_date=2026-11-01
check "edit saves and goes back to the list" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/me/prescriptions" ]; echo $?)"
req POST "$EDIT" --data-urlencode intent=end
req GET /me/prescriptions
check "stopped medication moves to Ended" "$(grep -q 'Terminés' "$OUT/last.body" && grep -q 'Vitamine D3' "$OUT/last.body"; echo $?)"
req GET "/me/prescriptions/00000000-0000-4000-8000-000000000000"
check "someone else's or unknown prescription is a 404" "$(is "$(status)" 404)"

req GET "/find?service=dentistry"
PROVIDER=$(grep -o 'href="/providers/[0-9a-f-]*[?"]' "$OUT/last.body" | head -1 | sed 's|href="/providers/||; s|[?"]$||')
req POST "/providers/$PROVIDER" --data-urlencode intent=save
req GET /me/saved
check "saved place appears in favourites" "$([ "$(status)" = 200 ] && grep -q "href=\"/providers/$PROVIDER\"" "$OUT/last.body"; echo $?)"

req GET /me/notifications
check "notifications page lists the seeded alert" "$(body_has 'Il vous reste peu de Metformin')"
req POST /me/notifications
req GET /me
check "after 'mark all read' the header badge is gone" "$(body_lacks 'notification non lue')"

req GET /me/privacy/export
check "data export downloads JSON with my prescriptions" "$([ "$(status)" = 200 ] && grep -qi 'content-disposition: attachment' "$OUT/last.headers" && grep -q 'Vitamine D3' "$OUT/last.body"; echo $?)"
req POST /me/privacy --data-urlencode confirm=oops
check "account deletion needs the confirmation word" "$([ "$(status)" = 400 ] && grep -q 'ne correspond pas' "$OUT/last.body"; echo $?)"
req POST /me/privacy --data-urlencode confirm=SUPPRIMER
check "without a service role key, deletion explains it's not enabled" "$([ "$(status)" = 503 ] && grep -q "pas encore activée" "$OUT/last.body"; echo $?)"

as_visitor
req POST "/providers/$PROVIDER" --data-urlencode intent=save
check "visitor pressing save is sent to sign in and back" "$([ "$(status)" = 302 ] && header location | grep -q "/auth?redirectTo=%2Fproviders%2F$PROVIDER"; echo $?)"
req GET /me/privacy/export
check "visitor can't download anyone's data" "$(is "$(status)" 302)"
