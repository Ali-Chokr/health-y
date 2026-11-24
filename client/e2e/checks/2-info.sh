# Phase 2: information hub.
as_visitor
req GET /info
check "info hub lists topics and medications in French" "$([ "$(status)" = 200 ] && grep -q 'Douleur au genou' "$OUT/last.body" && grep -q 'Atorvastatine' "$OUT/last.body"; echo $?)"
req GET /info -H 'Accept-Language: en'
check "info hub in English" "$(grep -q 'Knee pain' "$OUT/last.body" && grep -q 'Atorvastatin' "$OUT/last.body"; echo $?)"
req GET "/info?q=genou"
check "search 'genou' finds the knee topic only" "$(grep -q 'Douleur au genou' "$OUT/last.body" && ! grep -q 'Mal de dents' "$OUT/last.body"; echo $?)"
req GET "/info?q=zzzz"
check "search with no match says so" "$(body_has 'Aucune fiche ne correspond')"
req GET /info/topics/child-fever
check "topic page: red flags, who can help (links to /find)" "$([ "$(status)" = 200 ] && grep -q 'moins de 3 mois' "$OUT/last.body" && grep -q 'href="/find?service=pediatrics"' "$OUT/last.body"; echo $?)"
check "topic page is marked as demo content" "$(body_has 'Contenu de démonstration')"
check "topic page meta description" "$(grep -q '<meta name="description" content="La fièvre' "$OUT/last.body"; echo $?)"
req GET /info/topics/no-such-topic
check "unknown topic is a 404" "$(is "$(status)" 404)"
req GET /info/medications/atorvastatin
check "medication page in French with side effects" "$([ "$(status)" = 200 ] && grep -q 'Douleurs musculaires' "$OUT/last.body" && grep -q 'href="/find?service=pharmacy"' "$OUT/last.body"; echo $?)"
req GET /info/professionals
check "professionals guide shows referral info" "$([ "$(status)" = 200 ] && grep -q 'Accès direct, sans référence' "$OUT/last.body" && grep -q 'habituellement demandée' "$OUT/last.body"; echo $?)"
