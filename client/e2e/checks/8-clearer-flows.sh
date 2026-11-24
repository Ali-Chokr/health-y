# Clearer flows: confirm from the medication list, dose moments, pending bookings, service details.
# Uses $CLINIC from t-4 (an optometry clinic owned by owner@example.com, with online booking).

# --- "Get it confirmed" right on the medication list
sign_in pat@example.com
req GET /me/prescriptions
check "the medication list offers 'Faire confirmer par ma clinique'" "$(body_has 'Faire confirmer par ma clinique')"
check "with the partner clinics to choose from, in place" "$(grep -q 'name="intent" value="request-confirmation"' "$OUT/last.body" && grep -q "<option value=\"$CLINIC\"" "$OUT/last.body"; echo $?)"
RX=$(grep -o 'name="prescription_id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST /me/prescriptions --data-urlencode intent=request-confirmation --data-urlencode "prescription_id=$RX" --data-urlencode "provider_id=$CLINIC"
check "asking from the list sends the request" "$([ "$(status)" = 200 ] && grep -q 'Demande envoyée à la clinique' "$OUT/last.body"; echo $?)"
req GET /me/prescriptions
check "the medication then shows the request is pending" "$(body_has 'Confirmation demandée')"
req POST /me/prescriptions --data-urlencode intent=request-confirmation --data-urlencode "prescription_id=$RX" --data-urlencode "provider_id=$CLINIC"
check "asking twice is refused politely" "$(is "$(status)" 400)"
sign_in owner@example.com
req GET "/portal/$CLINIC/requests"
REQ2=$(grep -o 'name="id" value="[0-9a-f-]*"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
req POST "/portal/$CLINIC/requests" --data-urlencode kind=confirmation --data-urlencode "id=$REQ2" --data-urlencode decision=confirm --data-urlencode "quantity=30" --data-urlencode "supply_end_date=$(date -d '+20 days' +%F)"
sign_in pat@example.com
req GET /me/prescriptions
check "once the clinic confirms, the list says who confirmed it" "$(grep -q 'Confirmé par la clinique' "$OUT/last.body" && grep -q 'Optométrie' "$OUT/last.body"; echo $?)"

# --- Cancelling a pending confirmation request, from the medication list
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode medication_id=other --data-urlencode "medication_name=Annulation E2E" --data-urlencode dosage=1 --data-urlencode unit=mg   --data-urlencode dose_times=09:00 --data-urlencode start_date=2026-11-01
CANCEL_RX=$(grep -o 'Annulation E2E.*' "$OUT/last.body" | grep -o 'name="prescription_id" value="[0-9a-f-]*"' | head -1 | sed 's|.*value="||; s|"||')
req POST /me/prescriptions --data-urlencode intent=request-confirmation --data-urlencode "prescription_id=$CANCEL_RX" --data-urlencode "provider_id=$CLINIC"
check "a pending confirmation offers 'Annuler la demande' on the list" "$(grep -o 'Annulation E2E.*' "$OUT/last.body" | grep -q 'name="intent" value="cancel-confirmation"'; echo $?)"
CANCEL_REQ=$(grep -o 'Annulation E2E.*' "$OUT/last.body" | grep -o 'value="cancel-confirmation"/><input type="hidden" name="request_id" value="[0-9a-f-]*"' | head -1 | sed 's|.*value="||; s|"||')
req POST /me/prescriptions --data-urlencode intent=cancel-confirmation --data-urlencode "request_id=$CANCEL_REQ"
check "cancelling it brings back 'Faire confirmer par ma clinique'" "$([ "$(status)" = 200 ] && grep -q 'Demande annulée' "$OUT/last.body" && grep -o 'Annulation E2E.*' "$OUT/last.body" | grep -q 'name="prescription_id" value="'"$CANCEL_RX"'"'; echo $?)"
req POST /me/prescriptions --data-urlencode intent=request-confirmation --data-urlencode "prescription_id=$CANCEL_RX" --data-urlencode "provider_id=$CLINIC"
check "and it can be asked again" "$([ "$(status)" = 200 ] && grep -q 'Demande envoyée à la clinique' "$OUT/last.body"; echo $?)"

# --- Dose times: one field per dose, and an empty one to add a time
req GET /me/prescriptions
check "the add form has no times of day to tick" "$(grep -q 'name="moment"' "$OUT/last.body"; [ $? -ne 0 ]; echo $?)"
check "it starts with 08:00 and an empty field to add a time" "$(grep -q 'name="dose_times" value="08:00"' "$OUT/last.body" && grep -q 'Ajouter une heure' "$OUT/last.body"; echo $?)"
check "with a summary of the reminders" "$(body_has 'Un rappel par jour, à 08:00.')"
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode medication_id=other --data-urlencode "medication_name=Melatonine E2E" --data-urlencode dosage=3 --data-urlencode unit=mg \
  --data-urlencode dose_times=22:30 --data-urlencode dose_times=07:15 --data-urlencode dose_times= --data-urlencode start_date=2026-11-01
check "a medication is saved with its times, in order" "$([ "$(status)" = 200 ] && grep -q '07:15, 22:30' "$OUT/last.body"; echo $?)"
req POST /me/prescriptions --data-urlencode intent=create --data-urlencode medication_id=other --data-urlencode "medication_name=Rien E2E" --data-urlencode dosage=1 --data-urlencode unit=mg \
  --data-urlencode dose_times= --data-urlencode start_date=2026-11-01
check "no time at all is refused" "$([ "$(status)" = 400 ] && grep -q 'Choisissez au moins une heure de prise' "$OUT/last.body"; echo $?)"
EDIT=$(grep -o 'Melatonine E2E.*' "$OUT/last.body" | grep -o 'href="/me/prescriptions/[0-9a-f-]*"' | head -1 | sed 's|href="||; s|"||')
req GET "$EDIT"
check "editing shows the saved times" "$(grep -q 'name="dose_times" value="07:15"' "$OUT/last.body" && grep -q 'name="dose_times" value="22:30"' "$OUT/last.body"; echo $?)"

# --- A dose can be logged before its time (the day's last dose, 22:30), and adherence counts it at once
adherence_week() { grep -o '[0-9]* prises · [0-9]* sautées · [0-9]* manquées' "$OUT/last.body" | head -1; }
count_of() { echo "$1" | awk -v word="$2" '{ for (i = 2; i <= NF; i++) if ($i == word) print $(i - 1) }'; } # "3 prises · …" prises -> 3
req GET /me
ADH0="$(adherence_week)"
# The overview: one card per medication, showing only the dose to act on now.
CARD="$(cat "$OUT/last.body")"; CARD="${CARD#*Melatonine E2E</h3>}"; CARD="${CARD%%</details>*}"
check "each medication has its own card with its day's progress" "$(printf '%s' "$CARD" | grep -q '0 sur 2 faites'; echo $?)"
check "with 07:15 not logged yet, the card shows it, not 22:30" "$(printf '%s' "$CARD" | grep -o 'font-mono text-lg font-semibold text-ink-1">[^<]*' | head -1 | grep -q '07 h 15'; echo $?)"
check "every dose of the day is behind 'Voir les 2 prises'" "$(printf '%s' "$CARD" | grep -q 'Voir les 2 prises'; echo $?)"
LAST_RX="${EDIT##*/}"
LAST_AT=$(grep -o 'name="scheduled_for" value="[^"]*T0[23]:30:00+00:00"' "$OUT/last.body" | head -1 | sed 's|.*value="||; s|"||')
check "the 22:30 dose can be found in that list" "$([ -n "$LAST_AT" ]; echo $?)"
req POST "/me?index" --data-urlencode "prescription_id=$LAST_RX" --data-urlencode "scheduled_for=$LAST_AT" --data-urlencode status=taken
check "it can be marked taken ahead of time" "$(is "$(status)" 200)"
req GET /me
BEFORE="$(cat "$OUT/last.body")"; BEFORE="${BEFORE%%value=\"$LAST_AT\"*}"
check "and then shows as taken" "$(printf '%s' "$BEFORE" | grep -o '>[^<]*</span>' | tail -1 | grep -q '>Prise</span>'; echo $?)"
ADH1="$(adherence_week)"
check "the 7-day adherence counts it right away" "$(is "$(count_of "$ADH1" prises)" "$(( $(count_of "$ADH0" prises) + 1 ))")"
req POST "/me?index" --data-urlencode "prescription_id=$LAST_RX" --data-urlencode "scheduled_for=$LAST_AT" --data-urlencode status=skipped
check "or skipped" "$(is "$(status)" 200)"
req GET /me
ADH2="$(adherence_week)"
check "and adherence then counts it as skipped instead" "$([ "$(count_of "$ADH2" sautées)" = "$(( $(count_of "$ADH0" sautées) + 1 ))" ] && [ "$(count_of "$ADH2" prises)" = "$(count_of "$ADH0" prises)" ]; echo $?)"
check "the stand-in refused nothing as too early" "$(grep -q 'too early' "$OUT/supabase.log"; [ $? -ne 0 ]; echo $?)"

# --- Bookings waiting for the clinic have their own group, with their time
req GET "/providers/$CLINIC"
SLOT2=$(grep -o "href=\"/providers/$CLINIC/book/[0-9a-f-]*\"" "$OUT/last.body" | tail -1 | sed 's|.*/book/||; s|"||')
req POST "/providers/$CLINIC/book/$SLOT2" --data-urlencode "reason=Controle E2E"
check "a second booking is sent" "$(is "$(status)" 302)"
req GET /me/appointments
PENDING="$(cat "$OUT/last.body")"; PENDING="${PENDING#*La clinique doit accepter ces demandes}"; PENDING="${PENDING%%>À venir<*}"
check "it's listed under 'En attente de confirmation'" "$(printf '%s' "$PENDING" | grep -q 'Motif : Controle E2E'; echo $?)"
check "with its date (the booked slot stays visible to the patient)" "$(printf '%s' "$PENDING" | grep -q '<p class="font-semibold">[^<]'; echo $?)"
check "the cancelled one is under 'Passés et annulés', not with the pending ones" "$(body_has 'Passés et annulés')"

# --- Opening a service on a listing
as_visitor
req GET "/find?service=optometry"
check "search results open the searched service on the listing" "$(body_has "href=\"/providers/$CLINIC?service=optometry\"")"
req GET "/providers/$CLINIC"
check "services start closed, with a hint to open them" "$(grep -q 'Cliquez sur un service' "$OUT/last.body" && ! grep -q '<details open=""' "$OUT/last.body"; echo $?)"
req GET "/providers/$CLINIC?service=optometry"
check "?service= opens that service" "$(body_has '<details open=""')"
check "which explains this kind of care" "$(body_has 'en quoi ça consiste')"
check "and says when the place hasn't described it yet" "$(body_has 'pas encore décrit ce service')"
check "with a link to other places offering it" "$(body_has 'href="/find?service=optometry"')"
check "and to this place's online times" "$(body_has 'href="#online-booking"')"

sign_in owner@example.com
req POST "/portal/$CLINIC/listing" --data-urlencode intent=service --data-urlencode specialty_code=optometry --data-urlencode accepting=yes --data-urlencode price_from=95 --data-urlencode wait_days=4 \
  --data-urlencode "description_fr=Examen complet de 45 minutes, lunettes sur place (E2E)." --data-urlencode "description_en=A full 45-minute exam, glasses on site (E2E)."
check "the clinic describes its service in the portal" "$([ "$(status)" = 200 ] && grep -q 'Fiche mise à jour' "$OUT/last.body" && grep -q 'Examen complet de 45 minutes' "$OUT/last.body"; echo $?)"
as_visitor
req GET "/providers/$CLINIC?service=optometry"
check "visitors see that description" "$(body_has 'Examen complet de 45 minutes, lunettes sur place (E2E).')"
req GET "/providers/$CLINIC?service=optometry" -H 'Accept-Language: en-CA'
check "in English too" "$(body_has 'A full 45-minute exam, glasses on site (E2E).')"
