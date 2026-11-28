import { defineMessages } from '../define'

/** Shown only when the app runs as the local demo (`npm run demo`). */
export const demo = defineMessages({
  fr: {
    'demo.banner':
      'Démo locale : données et comptes fictifs, effacés quand la démo s’arrête. Votre vrai compte n’est pas ici.',
    'demo.banner.inbox': 'Courriels de la démo',
    'demo.inbox.title': 'Courriels de la démo',
    'demo.inbox.lead':
      'La démo n’envoie aucun vrai courriel. Les messages qu’elle aurait envoyés (confirmation d’inscription, mot de passe oublié) arrivent ici. Ouvrez les liens dans ce navigateur.',
    'demo.inbox.empty': 'Aucun courriel pour l’instant. Créez un compte ou utilisez « Mot de passe oublié ? ».',
    'demo.inbox.refresh': 'Actualiser',
    'demo.inbox.to': 'À : {to}',
    'demo.inbox.open': 'Ouvrir le lien',
    'demo.inbox.kind.signup': 'Confirmez votre inscription',
    'demo.inbox.kind.recovery': 'Choisissez un nouveau mot de passe',
    'demo.inbox.kind.no_account': 'Aucun courriel envoyé',
    'demo.inbox.noAccount':
      'Aucun compte de la démo n’utilise cette adresse. Les comptes de démo sont pat@example.com, admin@example.com et ceux créés depuis le lancement.',
    'demo.inbox.unavailable': 'La boîte de réception de la démo est introuvable. La démo est-elle lancée avec « npm run demo » ?',
  },
  en: {
    'demo.banner': "Local demo: fictional data and accounts, erased when the demo stops. Your real account isn't here.",
    'demo.banner.inbox': 'Demo emails',
    'demo.inbox.title': 'Demo emails',
    'demo.inbox.lead':
      "The demo doesn't send real email. The messages it would have sent (sign-up confirmation, forgotten password) arrive here. Open the links in this browser.",
    'demo.inbox.empty': 'No emails yet. Create an account or use "Forgot your password?".',
    'demo.inbox.refresh': 'Refresh',
    'demo.inbox.to': 'To: {to}',
    'demo.inbox.open': 'Open the link',
    'demo.inbox.kind.signup': 'Confirm your sign-up',
    'demo.inbox.kind.recovery': 'Choose a new password',
    'demo.inbox.kind.no_account': 'No email sent',
    'demo.inbox.noAccount':
      'No demo account uses this address. The demo accounts are pat@example.com, admin@example.com and those created since it started.',
    'demo.inbox.unavailable': "The demo's inbox can't be reached. Was the demo started with \"npm run demo\"?",
  },
})
