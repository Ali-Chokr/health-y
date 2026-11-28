# Forgotten password: the link on sign-in, the email, the link in it, choosing a new password.
mail_link() { grep "^MAIL to=$1 " "$OUT/supabase.log" | tail -1 | sed 's/.*link=//; s#^http://[^/]*##'; }

as_visitor
req POST /auth --data-urlencode mode=signup --data-urlencode email=reset@example.com --data-urlencode password=old-password1
confirm_signup reset@example.com
as_visitor
req GET /auth
check "sign-in form links to 'Mot de passe oublié ?'" "$(body_has 'href="/auth/forgot"')"
req GET "/auth?redirectTo=%2Fme%2Forders"
check "the link keeps where the person was going" "$(body_has 'href="/auth/forgot?redirectTo=%2Fme%2Forders"')"
req GET "/auth?mode=signup"
check "no forgot link on the sign-up form" "$(body_lacks 'href="/auth/forgot')"
req GET /auth/forgot
check "GET /auth/forgot is 200 in French" "$([ "$(status)" = 200 ] && grep -q 'Mot de passe oublié' "$OUT/last.body"; echo $?)"
req GET /auth/forgot -H 'Accept-Language: en-CA'
check "and in English" "$(body_has 'Forgot your password')"

# A second device, still signed in with the old password.
JAR="$OUT/jar-other-device.txt"; rm -f "$JAR"
req POST /auth --data-urlencode mode=signin --data-urlencode email=reset@example.com --data-urlencode password=old-password1
check "the account works with its old password on another device" "$(is "$(status)" 302)"

JAR="$OUT/jar-reset.txt"; rm -f "$JAR"
req POST /auth/forgot --data-urlencode email=reset@example.com
check "asking for a link shows 'Consultez vos courriels'" "$([ "$(status)" = 200 ] && grep -q 'Consultez vos courriels' "$OUT/last.body" && grep -q 'reset@example.com' "$OUT/last.body"; echo $?)"
check "the browser keeps the PKCE verifier in an HttpOnly cookie" "$(grep -i '^set-cookie: sb-127-auth-token-code-verifier=' "$OUT/last.headers" | grep -qi httponly; echo $?)"
LINK="$(mail_link reset@example.com)"
check "the email links to /auth/confirm, then /auth/reset" "$(case "$LINK" in /auth/confirm\?next=%2Fauth%2Freset\&code=*) echo 0;; *) echo 1;; esac)"
check "passwords never reach the stand-in's log" "$(grep -q 'old-password1' "$OUT/supabase.log"; [ $? -ne 0 ]; echo $?)"

req POST /auth/forgot --data-urlencode email=nobody@example.com
check "an unknown address gets the same answer" "$([ "$(status)" = 200 ] && grep -q 'Consultez vos courriels' "$OUT/last.body"; echo $?)"
check "and no email" "$(grep -q '^MAIL to=nobody@example.com' "$OUT/supabase.log"; [ $? -ne 0 ]; echo $?)"
req POST /auth/forgot --data-urlencode email=
check "an empty address is refused" "$([ "$(status)" = 400 ] && grep -q 'Entrez votre courriel' "$OUT/last.body"; echo $?)"

# Use the link in a browser that didn't ask for it: refused (PKCE), with a way to start again.
JAR="$OUT/jar-elsewhere.txt"; rm -f "$JAR"
req GET "$LINK"
check "the link fails in another browser, offering a new one" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/forgot?error=link_expired" ]; echo $?)"

JAR="$OUT/jar-reset.txt"
req GET "$LINK"
check "the link signs in and continues to /auth/reset" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/reset" ] && grep -qi '^set-cookie: sb-127-auth-token=' "$OUT/last.headers"; echo $?)"
req GET /auth/reset
check "/auth/reset names the account" "$([ "$(status)" = 200 ] && grep -q 'Pour le compte reset@example.com' "$OUT/last.body"; echo $?)"

JAR="$OUT/jar-elsewhere.txt"; rm -f "$JAR"
req GET "$LINK"
check "the link works only once" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/forgot?error=link_expired" ]; echo $?)"
req GET "/auth/forgot?error=link_expired"
check "which explains what went wrong" "$(body_has 'Ce lien a expiré ou a déjà servi')"
req GET /auth/reset
check "visitors can't open /auth/reset" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/forgot?error=link_expired" ]; echo $?)"
req POST /auth/reset --data-urlencode password=whatever-pw --data-urlencode confirm=whatever-pw
check "or post to it" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/forgot?error=link_expired" ]; echo $?)"

JAR="$OUT/jar-reset.txt"
req POST /auth/reset --data-urlencode password=new-password1 --data-urlencode confirm=new-password2
check "mismatched passwords are refused" "$([ "$(status)" = 400 ] && grep -q 'ne sont pas identiques' "$OUT/last.body"; echo $?)"
req POST /auth/reset --data-urlencode password=old-password1 --data-urlencode confirm=old-password1
check "the old password is refused" "$([ "$(status)" = 400 ] && grep -q 'Choisissez un mot de passe diff' "$OUT/last.body"; echo $?)"
req POST /auth/reset --data-urlencode password=new-password1 --data-urlencode confirm=new-password1
check "the new password is saved" "$([ "$(status)" = 200 ] && grep -q 'Mot de passe changé' "$OUT/last.body" && grep -q 'PASSWORD changed for=reset@example.com' "$OUT/supabase.log"; echo $?)"
check "and the other devices are signed out" "$(grep -q 'autres appareils ont été déconnectés' "$OUT/last.body" && grep -q 'LOGOUT scope=others' "$OUT/supabase.log"; echo $?)"
check "'Continuer' goes to /me" "$(body_has 'href="/me"')"
req GET /me
check "this browser stays signed in" "$([ "$(status)" = 200 ] && grep -q 'Bonjour, reset@example.com' "$OUT/last.body"; echo $?)"
JAR="$OUT/jar-other-device.txt"
req GET /me
check "the other device is signed out" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth?redirectTo=%2Fme" ]; echo $?)"

as_visitor
req POST /auth --data-urlencode mode=signin --data-urlencode email=reset@example.com --data-urlencode password=old-password1
check "the old password no longer works" "$(is "$(status)" 400)"
req POST /auth --data-urlencode mode=signin --data-urlencode email=reset@example.com --data-urlencode password=new-password1
check "the new one does" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/me" ]; echo $?)"

# Where the person was going survives the email.
JAR="$OUT/jar-pat-reset.txt"; rm -f "$JAR"
req POST /auth/forgot --data-urlencode email=pat@example.com --data-urlencode redirectTo=/me/orders
req GET "$(mail_link pat@example.com)"
check "after the link, /auth/reset still knows the destination" "$([ "$(status)" = 302 ] && [ "$(header location)" = "/auth/reset?redirectTo=%2Fme%2Forders" ]; echo $?)"
req POST /auth/forgot --data-urlencode email=pat@example.com
check "a second email within a minute is refused" "$([ "$(status)" = 429 ] && grep -q 'Trop de tentatives' "$OUT/last.body"; echo $?)"
