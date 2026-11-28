# Phase 6: search assistant (Claude stand-in at ANTHROPIC_BASE_URL).
# Accented text is sent as real UTF-8 (Git Bash would otherwise mangle it): utf8 "text" → url-encoded.
utf8() { node -e 'process.stdout.write(encodeURIComponent(process.argv[1]))' "$1"; }
ask() { req POST /assistant -H 'Content-Type: application/x-www-form-urlencoded' --data-binary "text=$(utf8 "$1")${2:+&near=$2}"; }

as_visitor
req GET /
check "home page has the assistant box posting to /assistant" "$(grep -q 'action="/assistant"' "$OUT/last.body"; echo $?)"

ask "Mon père a une douleur à la poitrine et n'arrive pas à respirer"
check "emergency words show 911 first" "$([ "$(status)" = 200 ] && grep -q 'Composez le 911 maintenant' "$OUT/last.body" && grep -q 'href="tel:911"' "$OUT/last.body"; echo $?)"
check "no AI call was made for the emergency" "$(grep -c '^CLAUDE' "$OUT/supabase.log" | grep -qx 0; echo $?)"
ask "I want to end my life"
check "crisis words show 988 and the Quebec line" "$(grep -q 'href="tel:988"' "$OUT/last.body" && grep -q 'APPELLE' "$OUT/last.body"; echo $?)"

ask "Mal au genou depuis le soccer, mon numéro 514-555-0123" H2T
check "AI suggestions are shown with their explanation" "$([ "$(status)" = 200 ] && grep -q 'Physiothérapie' "$OUT/last.body" && grep -q 'peut évaluer votre genou' "$OUT/last.body"; echo $?)"
check "result links keep the postal code" "$(grep -q 'href="/find?service=physiotherapy&amp;near=H2T"' "$OUT/last.body" && grep -q 'href="/find?service=family_medicine' "$OUT/last.body"; echo $?)"
check "the follow-up question and the AI disclosure are shown" "$(grep -q 'Le genou est-il enflé' "$OUT/last.body" && grep -q "Suggestions faites par l" "$OUT/last.body"; echo $?)"
check "the request used the refusal-fallback beta and the API key" "$(grep '^CLAUDE' "$OUT/supabase.log" | head -1 | grep -q 'beta=.*server-side-fallback-2026-07-01.* key=set'; echo $?)"
LAST=$(grep 'POST /v1/messages' "$OUT/supabase.log" | tail -1)
check "claude-opus-5-5, low effort, fallbacks on, JSON schema output" "$(echo "$LAST" | grep -q '"model":"claude-opus-5-5"' && echo "$LAST" | grep -q '"fallbacks":"default"' && echo "$LAST" | grep -q '"effort":"low"' && echo "$LAST" | grep -q '"type":"json_schema"'; echo $?)"
check "the phone number never reached the AI provider" "$(grep 'POST /v1/messages' "$OUT/supabase.log" | grep -q '514-555-0123'; [ $? -ne 0 ]; echo $?)"

ask "fièvre depuis hier"
check "'soon' urgency shows the see-someone-soon advice" "$(grep -q 'Faites-vous voir dans un jour ou deux' "$OUT/last.body" && grep -q 'href="/find?service=walk_in"' "$OUT/last.body"; echo $?)"
ask "schema-break mal aux dents"
check "an invalid AI answer falls back to keywords, still useful" "$(grep -q 'Dentiste' "$OUT/last.body" && grep -q 'partir des mots-clés' "$OUT/last.body"; echo $?)"
ask "a"
check "too-short descriptions are refused" "$([ "$(status)" = 400 ] && grep -q 'au moins 3 caract' "$OUT/last.body"; echo $?)"

for i in 1 2 3 4 5 6; do ask "mal au genou $i"; done
check "visitors are rate-limited (10 per hour)" "$([ "$(status)" = 429 ] && grep -q 'Trop de demandes' "$OUT/last.body"; echo $?)"
