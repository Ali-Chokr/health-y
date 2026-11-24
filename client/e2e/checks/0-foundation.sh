# Phase 0: rendering, language, auth flows.
as_visitor
req GET /
check "GET / is 200, server-rendered in French" "$([ "$(status)" = 200 ] && grep -q 'Trouvez le bon soin' "$OUT/last.body"; echo $?)"
check "<html lang=fr-CA>" "$(body_has '<html lang="fr-CA"')"
check "Tailwind utilities are in the built CSS" "$(cat build/client/assets/*.css | grep -q '\.bg-accent' && cat build/client/assets/*.css | grep -q '\.rounded-lg'; echo $?)"
req GET / -H 'Accept-Language: en-CA,en;q=0.9'
check "Accept-Language: en renders English" "$(body_has 'Find the right care')"
req GET /me
check "GET /me redirects visitors to sign in" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth?redirectTo=%2Fme" ]; echo $?)"
req GET /dashboard
check "old /dashboard URL moved permanently to /me" "$([ "$(status)" = 301 ] && [ "$(header location)" = "/me" ]; echo $?)"
req GET /no-such-page
check "unknown URL is a real 404 inside the layout" "$([ "$(status)" = 404 ] && grep -q 'Page introuvable' "$OUT/last.body"; echo $?)"
req POST /lang --data-urlencode lang=en --data-urlencode redirectTo=/auth
check "language switch sets the cookie and returns to the page" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth" ] && grep -qi '^set-cookie: health_y_lang=en' "$OUT/last.headers"; echo $?)"
req GET /auth
check "the saved language wins" "$(body_has 'Sign in')"
as_visitor
req POST /auth --data-urlencode mode=signin --data-urlencode email=pat@example.com --data-urlencode password=wrong
check "wrong password: 400 with a French error" "$([ "$(status)" = 400 ] && grep -q 'Courriel ou mot de passe incorrect' "$OUT/last.body"; echo $?)"
sign_in pat@example.com
check "sign-in redirects to /me with an HttpOnly session cookie" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/me" ] && grep -i '^set-cookie: sb-127-auth-token=' "$OUT/last.headers" | grep -qi httponly; echo $?)"
req GET /me
check "/me renders for the signed-in user" "$([ "$(status)" = 200 ] && grep -q 'Bonjour, pat@example.com' "$OUT/last.body"; echo $?)"
req POST /auth/sign-out
check "sign-out clears the cookie" "$(grep -i '^set-cookie: sb-127-auth-token' "$OUT/last.headers" | grep -qi 'max-age=0'; echo $?)"
as_visitor
req POST /auth --data-urlencode mode=signup --data-urlencode email=new@example.com --data-urlencode password=pw123456
check "sign-up shows the check-your-email notice" "$([ "$(status)" = 200 ] && grep -q 'Consultez vos courriels' "$OUT/last.body"; echo $?)"
SIGNUP_JAR="$JAR"
JAR="$OUT/jar-too-soon.txt"; rm -f "$JAR"
req POST /auth --data-urlencode mode=signin --data-urlencode email=new@example.com --data-urlencode password=pw123456
check "signing in before confirming the email is refused" "$([ "$(status)" = 400 ] && grep -q 'Confirmez d' "$OUT/last.body"; echo $?)"
JAR="$SIGNUP_JAR"
confirm_signup new@example.com
check "the emailed link confirms and signs in" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/me" ] && grep -qi '^set-cookie: sb-127-auth-token=' "$OUT/last.headers"; echo $?)"
req GET /me
check "as the new account" "$(body_has 'Bonjour, new@example.com')"
as_visitor
req POST /auth --data-urlencode mode=signin --data-urlencode email=new@example.com --data-urlencode password=pw123456
check "after that, the password works" "$(is "$(status)" 302)"
req POST /auth --data-urlencode mode=signup --data-urlencode email=pat@example.com --data-urlencode password=another-pw
req POST /auth --data-urlencode mode=signin --data-urlencode email=pat@example.com --data-urlencode password=right-password
check "signing up with a taken address doesn't change that account" "$(is "$(status)" 302)"
as_visitor
req GET /demo/inbox
check "the demo's inbox is a 404 outside the demo" "$(is "$(status)" 404)"
req GET /
check "and there's no demo banner" "$(body_lacks 'Démo locale')"
