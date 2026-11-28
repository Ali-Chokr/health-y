# Phase 4: claims, partner portal, booking.
as_visitor
req POST /auth --data-urlencode mode=signup --data-urlencode email=owner@example.com --data-urlencode password=right-password
confirm_signup owner@example.com
sign_in owner@example.com
req GET "/find?service=optometry"
CLINIC=$(grep -o 'href="/providers/[0-9a-f-]*[?"]' "$OUT/last.body" | head -1 | sed 's|href="/providers/||; s|[?"]$||')
req GET "/providers/$CLINIC"
check "listing offers 'Work here? Manage this listing'" "$(grep -q "href=\"/providers/$CLINIC/claim\"" "$OUT/last.body"; echo $?)"
req POST "/providers/$CLINIC/claim" --data-urlencode "contact_name=Dre Démo" --data-urlencode "role_title=Optométriste, propriétaire" --data-urlencode professional_order=OOQ --data-urlencode permit_number=E2E-123
check "claim is submitted" "$([ "$(status)" = 200 ] && grep -q 'Demande envoyée' "$OUT/last.body"; echo $?)"
req GET "/providers/$CLINIC/claim"
check "claim page then shows it's being checked" "$(body_has 'en cours de vérification')"
req GET "/portal/$CLINIC"
check "no portal access before approval (404)" "$(is "$(status)" 404)"

sign_in admin@example.com
req GET /admin/claims
check "admin sees the claim with the permit number" "$([ "$(status)" = 200 ] && grep -q 'E2E-123' "$OUT/last.body"; echo $?)"
CLAIM=$(grep -o 'name="claim_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST /admin/claims --data-urlencode "claim_id=$CLAIM" --data-urlencode decision=approve --data-urlencode "note=Vérifié au registre"
check "admin approves the claim" "$(is "$(status)" 200)"

sign_in owner@example.com
req GET /
check "header now shows the partner portal" "$(body_has 'href="/portal"')"
req GET /portal
check "/portal goes straight to the only clinic" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/portal/$CLINIC" ]; echo $?)"
req GET "/portal/$CLINIC"
check "portal overview renders" "$([ "$(status)" = 200 ] && grep -q 'Portail partenaire' "$OUT/last.body"; echo $?)"
req POST "/portal/$CLINIC/listing" --data-urlencode intent=listing --data-urlencode phone=514-555-0142 --data-urlencode "languages=fr, en, es" --data-urlencode wheelchair=yes --data-urlencode booking_enabled=on --data-urlencode "description_fr=Examens de la vue (démo)"
check "owner updates the listing and turns on online booking" "$([ "$(status)" = 200 ] && grep -q 'Fiche mise à jour' "$OUT/last.body"; echo $?)"
req POST "/portal/$CLINIC/listing" --data-urlencode intent=hours --data-urlencode opens_1=09:00 --data-urlencode closes_1=17:00 --data-urlencode closed_2=on --data-urlencode closed_3=on --data-urlencode closed_4=on --data-urlencode closed_5=on --data-urlencode closed_6=on --data-urlencode closed_0=on
check "owner sets opening hours" "$(is "$(status)" 200)"
DAY=$(date -d "+3 days" +%F)
req POST "/portal/$CLINIC/slots" --data-urlencode intent=create --data-urlencode specialty_code=optometry --data-urlencode "date=$DAY" --data-urlencode start=09:00 --data-urlencode end=11:00 --data-urlencode duration=30
check "owner creates 4 slots" "$([ "$(status)" = 200 ] && grep -q '4 créneaux créés' "$OUT/last.body"; echo $?)"

sign_in pat@example.com
req GET "/portal/$CLINIC"
check "someone else's portal is a 404" "$(is "$(status)" 404)"
req GET "/providers/$CLINIC"
check "public listing shows the new phone and online booking" "$(grep -q '514-555-0142' "$OUT/last.body" && grep -q 'Réserver en ligne' "$OUT/last.body"; echo $?)"
SLOT=$(grep -o "href=\"/providers/$CLINIC/book/[0-9a-f-]*\"" "$OUT/last.body" | head -1 | sed 's|.*/book/||; s|"||')
req GET "/providers/$CLINIC/book/$SLOT"
check "booking page confirms the time and what the clinic will see" "$([ "$(status)" = 200 ] && grep -q 'Confirmer la demande' "$OUT/last.body" && grep -q 'votre courriel' "$OUT/last.body"; echo $?)"
req POST "/providers/$CLINIC/book/$SLOT" --data-urlencode "reason=Examen annuel E2E"
check "booking redirects to my appointments" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/me/appointments?booked=1" ]; echo $?)"
req GET "/me/appointments?booked=1"
check "my appointment shows as waiting for confirmation" "$(grep -q 'Demande envoyée' "$OUT/last.body" && grep -q 'En attente de confirmation' "$OUT/last.body"; echo $?)"
req POST "/providers/$CLINIC/book/$SLOT" --data-urlencode reason=again
check "the same slot can't be booked twice" "$([ "$(status)" = 409 ] && grep -q "vient d" "$OUT/last.body"; echo $?)"

sign_in owner@example.com
req GET "/portal/$CLINIC/bookings"
check "clinic sees the request with the patient's email and reason" "$(grep -q 'pat@example.com' "$OUT/last.body" && grep -q 'Examen annuel E2E' "$OUT/last.body"; echo $?)"
APPT=$(grep -o 'name="appointment_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/portal/$CLINIC/bookings" --data-urlencode "appointment_id=$APPT" --data-urlencode action=confirm --data-urlencode "note=Apportez vos lunettes"
check "clinic confirms" "$(is "$(status)" 200)"

sign_in pat@example.com
req GET /me/appointments
check "patient sees it confirmed, with the clinic's note" "$(grep -q '>Confirmé<' "$OUT/last.body" && grep -q 'Apportez vos lunettes' "$OUT/last.body"; echo $?)"
req GET /me/notifications
check "patient was notified of the confirmation" "$(body_has 'Rendez-vous confirmé')"
req POST /me/appointments --data-urlencode "appointment_id=$APPT"
check "patient cancels" "$([ "$(status)" = 200 ] && grep -q 'Rendez-vous annulé' "$OUT/last.body"; echo $?)"
req GET "/providers/$CLINIC/book/$SLOT"
check "the cancelled slot can be booked again" "$(body_has 'Envoyer la demande')"

as_visitor
req GET "/providers/$CLINIC/book/$SLOT"
check "visitors must sign in to book" "$(is "$(status)" 302)"
