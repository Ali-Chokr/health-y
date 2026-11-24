# Phase 5: confirmation, renewals, pharmacy orders, consent. Uses CLINIC from t-4 (owner@example.com).
sign_in pat@example.com
req GET /me
RX=$(grep -o 'name="prescription_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req GET "/me/prescriptions/$RX"
check "prescription page offers to ask a partner clinic to confirm" "$(grep -q 'Demander la confirmation' "$OUT/last.body" && grep -q "value=\"$CLINIC\"" "$OUT/last.body"; echo $?)"
req POST "/me/prescriptions/$RX" --data-urlencode intent=request-confirmation --data-urlencode "provider_id=$CLINIC"
check "confirmation request sent" "$([ "$(status)" = 200 ] && grep -q 'Demande envoyée à la clinique' "$OUT/last.body"; echo $?)"
req GET "/me/orders"
check "orders page says nothing is confirmed yet" "$(body_has "Aucune ordonnance confirmée")"

sign_in owner@example.com
req GET "/portal/$CLINIC/requests"
check "clinic sees the confirmation request with the medication and patient" "$(grep -q 'Metformin' "$OUT/last.body" && grep -q 'pat@example.com' "$OUT/last.body"; echo $?)"
REQ=$(grep -o 'name="id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/portal/$CLINIC/requests" --data-urlencode kind=confirmation --data-urlencode "id=$REQ" --data-urlencode decision=confirm --data-urlencode "quantity=180 comprimés" --data-urlencode "supply_end_date=$(date -d '+20 days' +%F)"
check "clinic confirms the prescription" "$([ "$(status)" = 200 ] && grep -q '\"ok\":true\|Traitées' "$OUT/last.body"; echo $?)"

sign_in pat@example.com
req GET "/me/prescriptions/$RX"
check "prescription now shows who confirmed it" "$(body_has 'Confirmée par')"
req POST "/me/prescriptions/$RX" --data-urlencode intent=alerts-on --data-urlencode "provider_id=$CLINIC"
check "patient turns on renewal alerts" "$(body_has 'Alertes de renouvellement activées')"
req GET /me/orders
check "confirmed prescription appears in renewals and orders" "$(grep -q 'Demander un renouvellement' "$OUT/last.body"; echo $?)"
PHARMACY=$(grep -o 'name="pharmacy_id"><option value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*<option value="||; s|"||')
check "order form lists the partner pharmacy" "$([ -n "$PHARMACY" ]; echo $?)"
req POST /me/orders --data-urlencode intent=renew --data-urlencode "prescription_id=$RX"
check "renewal request sent to the prescriber" "$(body_has 'Demande de renouvellement envoyée')"
req POST /me/orders --data-urlencode intent=renew --data-urlencode "prescription_id=$RX"
check "a second renewal request is refused politely" "$([ "$(status)" = 400 ] && grep -q 'déjà en cours' "$OUT/last.body"; echo $?)"

sign_in owner@example.com
req GET "/portal/$CLINIC/requests"
REN=$(grep -o 'name="kind" value="renewal"/><input type="hidden" name="id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*name="id" value="||; s|"||')
req POST "/portal/$CLINIC/requests" --data-urlencode kind=renewal --data-urlencode "id=$REN" --data-urlencode decision=renew --data-urlencode "new_supply_end_date=$(date -d '+60 days' +%F)"
check "clinic renews" "$(is "$(status)" 200)"

sign_in pat@example.com
req GET /me/orders
check "the renewal shows as renewed" "$(body_has '>Renouvelée<')"
check "an answered request can't be cancelled" "$(grep -o 'name="intent" value="cancel-request"' "$OUT/last.body" | wc -l | grep -qx 0; echo $?)"

# Cancelling a pending renewal request (sent to the pharmacy this time)
req POST /me/orders --data-urlencode intent=renew --data-urlencode "prescription_id=$RX" --data-urlencode "provider_id=$PHARMACY"
check "a pending request offers 'Annuler la demande'" "$(grep -q 'Annuler la demande' "$OUT/last.body" && grep -q 'name="kind" value="renewal"' "$OUT/last.body"; echo $?)"
PENDING_REN=$(grep -o 'name="kind" value="renewal"/><input type="hidden" name="request_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST /me/orders --data-urlencode intent=cancel-request --data-urlencode kind=renewal --data-urlencode "request_id=$PENDING_REN"
check "the patient cancels it" "$([ "$(status)" = 200 ] && grep -q 'Demande annulée' "$OUT/last.body" && grep -q '>Annulée<' "$OUT/last.body"; echo $?)"
req POST /me/orders --data-urlencode intent=cancel-request --data-urlencode kind=renewal --data-urlencode "request_id=$PENDING_REN"
check "cancelling it twice is refused" "$(is "$(status)" 400)"
sign_in admin@example.com
req GET "/portal/$PHARMACY/requests"
check "the pharmacy sees it as cancelled, with nothing to answer" "$(grep -q '>Annulée<' "$OUT/last.body" && ! grep -q "name=\"id\" value=\"$PENDING_REN\"" "$OUT/last.body"; echo $?)"
sign_in pat@example.com
req GET /me/orders
req POST /me/orders --data-urlencode intent=order --data-urlencode "prescription_id=$RX" --data-urlencode "pharmacy_id=$PHARMACY" --data-urlencode fulfilment=pickup
check "order sent to the partner pharmacy" "$(body_has 'Commande envoyée à la pharmacie')"
req POST /me/orders --data-urlencode intent=order --data-urlencode "prescription_id=$RX" --data-urlencode "pharmacy_id=$PHARMACY" --data-urlencode fulfilment=pickup
check "a second active order is refused" "$(is "$(status)" 400)"

sign_in admin@example.com
req GET "/portal/$PHARMACY/orders"
check "pharmacy sees the order (Orders tab only for pharmacies)" "$(grep -q 'Metformin' "$OUT/last.body" && grep -q "href=\"/portal/$PHARMACY/orders\"" "$OUT/last.body"; echo $?)"
ORDER=$(grep -o 'name="order_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
for step in accept ready complete; do req POST "/portal/$PHARMACY/orders" --data-urlencode "order_id=$ORDER" --data-urlencode "step=$step"; done
check "pharmacy accepts, prepares and completes it" "$(is "$(status)" 200)"
req POST "/portal/$PHARMACY/orders" --data-urlencode "order_id=$ORDER" --data-urlencode step=accept
check "an impossible step is refused" "$(is "$(status)" 400)"

sign_in pat@example.com
req GET /me/orders
check "the order shows as completed" "$(body_has '>Terminée<')"
req GET /me/notifications
check "patient was told the order was ready" "$(body_has 'est prête')"
req POST /me/orders --data-urlencode intent=order --data-urlencode "prescription_id=$RX" --data-urlencode "pharmacy_id=$PHARMACY" --data-urlencode fulfilment=delivery --data-urlencode "address=123 rue Demo, Montreal"
sign_in admin@example.com
req GET "/portal/$PHARMACY/orders"
check "pharmacy sees the delivery address while the order is open" "$(body_has '123 rue Demo')"
ORDER=$(grep -o 'name="order_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/portal/$PHARMACY/orders" --data-urlencode "order_id=$ORDER" --data-urlencode step=reject --data-urlencode "note=Rupture de stock"
req GET "/portal/$PHARMACY/orders"
check "after rejection the address is gone" "$(body_lacks '123 rue Demo')"

sign_in pat@example.com
req GET /me/privacy
check "privacy page lists what the clinic and pharmacy can see" "$(grep -q 'Ce que les cliniques peuvent voir' "$OUT/last.body" && grep -q "value=\"$CLINIC\"" "$OUT/last.body"; echo $?)"
req POST /me/privacy --data-urlencode intent=revoke --data-urlencode "provider_id=$CLINIC"
check "patient withdraws the clinic's access" "$(body_has 'Accord retiré')"
sign_in owner@example.com
req GET "/portal/$CLINIC/requests"
check "the clinic no longer sees the patient's requests" "$(body_lacks 'pat@example.com')"

sign_in pat@example.com
req POST "/me/prescriptions/$RX" --data-urlencode intent=update --data-urlencode "medication_id=$MED" --data-urlencode dosage=850 --data-urlencode unit=mg --data-urlencode dose_times=08:00 --data-urlencode dose_times=20:00 --data-urlencode start_date=2026-11-01
req GET "/me/prescriptions/$RX"
check "changing the dose removes the clinic's confirmation" "$(grep -q 'Demander la confirmation' "$OUT/last.body" && ! grep -q 'Confirmée par' "$OUT/last.body"; echo $?)"
