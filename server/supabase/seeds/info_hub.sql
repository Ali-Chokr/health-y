-- Demo content for the health information hub (French and English).
-- Written for demonstration only: have a health professional review every page before launch,
-- and replace medication data with Health Canada's Drug Product Database and the RAMQ list.
-- Requires migrations 005 and the medications in seed.sql.

-- ---------------------------------------------------------------------------
-- Medications: French versions of the development seed
-- ---------------------------------------------------------------------------
update public.medications set
  name_fr = $$Metformine$$,
  description_fr = $$Médicament de première intention contre le diabète de type 2.$$,
  common_uses_fr = array[$$Diabète de type 2$$, $$Prédiabète$$, $$Syndrome des ovaires polykystiques$$],
  side_effects_fr = array[$$Nausées$$, $$Diarrhée$$, $$Maux de tête$$],
  interactions_fr = array[$$Certains produits de contraste$$, $$Consommation excessive d'alcool$$],
  source = 'synthetic'
where name = 'Metformin';

update public.medications set
  name_fr = $$Lisinopril$$,
  description_fr = $$Inhibiteur de l'ECA utilisé pour contrôler la pression artérielle.$$,
  common_uses_fr = array[$$Hypertension$$, $$Insuffisance cardiaque$$, $$Maladie coronarienne$$],
  side_effects_fr = array[$$Toux sèche$$, $$Étourdissements$$, $$Fatigue$$],
  interactions_fr = array[$$Anti-inflammatoires (AINS)$$, $$Suppléments de potassium$$, $$Diurétiques$$],
  source = 'synthetic'
where name = 'Lisinopril';

update public.medications set
  name_fr = $$Atorvastatine$$,
  description_fr = $$Statine utilisée pour contrôler le taux de cholestérol.$$,
  common_uses_fr = array[$$Cholestérol élevé$$, $$Prévention des maladies cardiovasculaires$$],
  side_effects_fr = array[$$Douleurs musculaires$$, $$Atteinte du foie (rare)$$, $$Troubles de mémoire (rare)$$],
  interactions_fr = array[$$Clarithromycine$$, $$Érythromycine$$, $$Gemfibrozil$$],
  source = 'synthetic'
where name = 'Atorvastatin';

update public.medications set
  name_fr = $$Lévothyroxine$$,
  description_fr = $$Hormone thyroïdienne de remplacement.$$,
  common_uses_fr = array[$$Hypothyroïdie$$, $$Cancer de la thyroïde$$],
  side_effects_fr = array[$$Tremblements$$, $$Transpiration$$, $$Anxiété$$],
  interactions_fr = array[$$Suppléments de calcium$$, $$Suppléments de fer$$, $$Antiacides$$],
  source = 'synthetic'
where name = 'Levothyroxine';

update public.medications set
  name_fr = $$Oméprazole$$,
  description_fr = $$Inhibiteur de la pompe à protons contre le reflux acide.$$,
  common_uses_fr = array[$$Reflux gastro-œsophagien$$, $$Ulcère gastroduodénal$$, $$Brûlures d'estomac$$],
  side_effects_fr = array[$$Maux de tête$$, $$Diarrhée$$, $$Nausées$$],
  interactions_fr = array[$$Clopidogrel$$, $$Kétoconazole$$, $$Méthotrexate$$],
  source = 'synthetic'
where name = 'Omeprazole';

update public.medications set
  name_fr = $$Amlodipine$$,
  description_fr = $$Bloqueur des canaux calciques utilisé pour la pression artérielle.$$,
  common_uses_fr = array[$$Hypertension$$, $$Angine de poitrine$$, $$Maladie coronarienne$$],
  side_effects_fr = array[$$Enflure des chevilles$$, $$Maux de tête$$, $$Étourdissements$$],
  interactions_fr = array[$$Inhibiteurs du CYP3A4$$, $$Simvastatine$$],
  source = 'synthetic'
where name = 'Amlodipine';

-- ---------------------------------------------------------------------------
-- Health topics
-- ---------------------------------------------------------------------------
insert into public.health_topics (slug, locale, title, summary, body, when_to_consult, red_flags, specialty_codes, source) values
($$knee-pain$$, 'fr', $$Douleur au genou$$,
 $$La plupart des douleurs au genou viennent d'un effort, d'une blessure sportive ou de l'usure, et s'améliorent avec le bon traitement.$$,
 $$Une douleur au genou peut venir des muscles, des tendons, des ligaments ou du cartilage. Le repos relatif, la glace les premiers jours et une reprise progressive de l'activité aident souvent.

Un physiothérapeute peut évaluer votre genou sans référence, vous proposer des exercices et vous dire si un autre avis est nécessaire. Votre médecin de famille peut demander des examens comme une radiographie.$$,
 $$Consultez si la douleur dure plus de quelques jours, revient souvent ou vous empêche de faire vos activités.$$,
 array[$$Impossible de mettre du poids sur la jambe après une chute ou un choc$$, $$Genou très enflé, rouge et chaud avec de la fièvre$$, $$Déformation visible du genou$$],
 array['physiotherapy', 'family_medicine', 'orthopedics'], 'synthetic'),
($$knee-pain$$, 'en', $$Knee pain$$,
 $$Most knee pain comes from strain, a sports injury or wear and tear, and gets better with the right care.$$,
 $$Knee pain can come from muscles, tendons, ligaments or cartilage. Relative rest, ice in the first days and a gradual return to activity often help.

A physiotherapist can assess your knee without a referral, give you exercises and tell you if you need another opinion. Your family doctor can order tests such as an X-ray.$$,
 $$See someone if the pain lasts more than a few days, keeps coming back or stops you from doing your usual activities.$$,
 array[$$You can't put weight on the leg after a fall or a blow$$, $$The knee is very swollen, red and hot, with a fever$$, $$The knee looks deformed$$],
 array['physiotherapy', 'family_medicine', 'orthopedics'], 'synthetic'),

($$back-pain$$, 'fr', $$Mal de dos$$,
 $$Le mal de dos est très courant. Dans la plupart des cas, il diminue en quelques semaines en restant actif.$$,
 $$Rester actif, en adaptant vos activités, aide généralement plus que le repos complet. La chaleur et de bonnes positions peuvent soulager.

Un physiothérapeute ou un chiropraticien peut vous aider à bouger mieux et à prévenir les récidives. Consultez votre médecin si la douleur ne s'améliore pas.$$,
 $$Consultez si la douleur dure plus de deux à trois semaines, descend dans une jambe ou vous réveille la nuit.$$,
 array[$$Perte de contrôle de la vessie ou des intestins$$, $$Engourdissement entre les jambes ou faiblesse soudaine des jambes$$, $$Mal de dos avec de la fièvre ou après une chute importante$$],
 array['physiotherapy', 'chiropractic', 'family_medicine'], 'synthetic'),
($$back-pain$$, 'en', $$Back pain$$,
 $$Back pain is very common. In most cases it eases within a few weeks if you stay active.$$,
 $$Staying active, while adapting what you do, usually helps more than complete rest. Heat and good positions can bring relief.

A physiotherapist or chiropractor can help you move better and prevent it from coming back. See your doctor if the pain doesn't improve.$$,
 $$See someone if the pain lasts more than two or three weeks, runs down a leg or wakes you up at night.$$,
 array[$$Loss of bladder or bowel control$$, $$Numbness between the legs or sudden weakness in the legs$$, $$Back pain with a fever or after a major fall$$],
 array['physiotherapy', 'chiropractic', 'family_medicine'], 'synthetic'),

($$sprained-ankle$$, 'fr', $$Entorse à la cheville$$,
 $$Une cheville tordue est souvent une entorse. La plupart guérissent bien, mais certaines demandent une radiographie.$$,
 $$Les premiers jours : protégez la cheville, appliquez de la glace, surélevez-la et bougez-la doucement selon la douleur.

Si vous pouvez marcher un peu, une clinique sans rendez-vous ou un physiothérapeute peut évaluer l'entorse. Une radiographie est parfois nécessaire pour vérifier qu'il n'y a pas de fracture.$$,
 $$Consultez si vous avez de la difficulté à marcher, si l'enflure est importante ou si la douleur ne diminue pas après quelques jours.$$,
 array[$$Impossible de faire quatre pas$$, $$Douleur vive quand on appuie sur l'os$$, $$Pied froid, bleu ou engourdi$$],
 array['physiotherapy', 'walk_in', 'xray'], 'synthetic'),
($$sprained-ankle$$, 'en', $$Sprained ankle$$,
 $$A twisted ankle is often a sprain. Most heal well, but some need an X-ray.$$,
 $$In the first days: protect the ankle, use ice, raise it and move it gently as pain allows.

If you can walk a little, a walk-in clinic or a physiotherapist can assess the sprain. An X-ray is sometimes needed to rule out a fracture.$$,
 $$See someone if walking is difficult, the swelling is large or the pain isn't easing after a few days.$$,
 array[$$You can't take four steps$$, $$Sharp pain when pressing on the bone$$, $$The foot is cold, blue or numb$$],
 array['physiotherapy', 'walk_in', 'xray'], 'synthetic'),

($$child-fever$$, 'fr', $$Fièvre chez l'enfant$$,
 $$La fièvre est fréquente chez l'enfant et souvent causée par un virus. L'état général de l'enfant compte plus que le chiffre du thermomètre.$$,
 $$Faites boire l'enfant souvent et laissez-le se reposer. Un médicament contre la fièvre peut le rendre plus confortable : demandez conseil à votre pharmacien pour la dose selon son poids.

En cas de doute, Info-Santé 811 vous conseille 24 heures sur 24 et vous dit où consulter.$$,
 $$Consultez si la fièvre dure plus de 72 heures, si l'enfant boit peu ou si vous êtes inquiet.$$,
 array[$$Bébé de moins de 3 mois avec une fièvre de 38 °C ou plus$$, $$Difficulté à respirer$$, $$Enfant très somnolent ou difficile à réveiller$$, $$Taches sur la peau qui ne pâlissent pas quand on appuie dessus$$],
 array['pediatrics', 'family_medicine', 'walk_in'], 'synthetic'),
($$child-fever$$, 'en', $$Fever in children$$,
 $$Fever is common in children and often caused by a virus. How the child seems matters more than the number on the thermometer.$$,
 $$Give the child plenty to drink and let them rest. A fever medicine can make them more comfortable: ask your pharmacist for the right dose for their weight.

If in doubt, Info-Santé 811 gives advice 24/7 and tells you where to go.$$,
 $$See someone if the fever lasts more than 72 hours, the child is drinking little or you're worried.$$,
 array[$$Baby under 3 months old with a fever of 38 °C or more$$, $$Trouble breathing$$, $$Child very drowsy or hard to wake up$$, $$Spots on the skin that don't fade when pressed$$],
 array['pediatrics', 'family_medicine', 'walk_in'], 'synthetic'),

($$anxiety-stress$$, 'fr', $$Anxiété et stress$$,
 $$L'anxiété et le stress sont des réactions normales, mais ils deviennent un problème quand ils durent et nuisent au quotidien.$$,
 $$Le sommeil, l'activité physique et parler à des proches aident souvent. Quand cela ne suffit pas, un psychologue peut vous aider avec une psychothérapie adaptée.

Le réseau public (CLSC) offre des services de santé mentale gratuits, parfois avec une attente. Info-Social 811, option 2, offre une écoute professionnelle 24 heures sur 24.$$,
 $$Consultez si l'anxiété dure plusieurs semaines, perturbe votre sommeil, votre travail ou vos relations.$$,
 array[$$Idées suicidaires : appelez ou textez le 988, ou le 1 866 APPELLE (277-3553)$$, $$Danger immédiat pour vous ou une autre personne : composez le 911$$],
 array['psychology', 'family_medicine'], 'synthetic'),
($$anxiety-stress$$, 'en', $$Anxiety and stress$$,
 $$Anxiety and stress are normal reactions, but they become a problem when they last and get in the way of daily life.$$,
 $$Sleep, physical activity and talking to people close to you often help. When that isn't enough, a psychologist can help with suitable therapy.

The public network (CLSC) offers free mental health services, sometimes with a wait. Info-Social 811, option 2, offers professional support 24/7.$$,
 $$See someone if the anxiety lasts several weeks or disturbs your sleep, work or relationships.$$,
 array[$$Thoughts of suicide: call or text 988, or 1 866 APPELLE (277-3553)$$, $$Immediate danger to you or someone else: call 911$$],
 array['psychology', 'family_medicine'], 'synthetic'),

($$toothache$$, 'fr', $$Mal de dents$$,
 $$Un mal de dents signale souvent une carie, une gencive irritée ou une dent fêlée. Un dentiste peut trouver la cause.$$,
 $$En attendant le rendez-vous, rincez avec de l'eau tiède et demandez conseil à votre pharmacien pour soulager la douleur.

Beaucoup de cliniques dentaires gardent des plages pour les urgences : appelez tôt le matin.$$,
 $$Consultez un dentiste rapidement si la douleur est forte, dure plus de deux jours ou s'accompagne d'enflure.$$,
 array[$$Enflure du visage avec de la fièvre$$, $$Difficulté à avaler ou à respirer$$],
 array['dentistry'], 'synthetic'),
($$toothache$$, 'en', $$Toothache$$,
 $$A toothache often means a cavity, irritated gums or a cracked tooth. A dentist can find the cause.$$,
 $$Until your appointment, rinse with warm water and ask your pharmacist how to ease the pain.

Many dental clinics keep slots for emergencies: call early in the morning.$$,
 $$See a dentist soon if the pain is severe, lasts more than two days or comes with swelling.$$,
 array[$$Facial swelling with a fever$$, $$Trouble swallowing or breathing$$],
 array['dentistry'], 'synthetic'),

($$eye-exam$$, 'fr', $$Examen de la vue$$,
 $$Un optométriste examine votre vue et la santé de vos yeux, sans référence.$$,
 $$L'examen permet de vérifier si vous avez besoin de lunettes ou de lentilles et de dépister des maladies des yeux.

Selon votre âge et votre situation, l'examen peut être couvert par la RAMQ. Renseignez-vous auprès de la clinique.$$,
 $$Faites examiner votre vue si vous voyez flou, avez souvent mal à la tête en lisant ou si votre dernier examen date de plusieurs années.$$,
 array[$$Perte de vision soudaine$$, $$Blessure à l'œil ou produit chimique dans l'œil$$, $$Éclairs lumineux ou rideau noir dans le champ de vision$$],
 array['optometry'], 'synthetic'),
($$eye-exam$$, 'en', $$Eye exam$$,
 $$An optometrist checks your vision and the health of your eyes, no referral needed.$$,
 $$The exam tells you whether you need glasses or contact lenses and screens for eye diseases.

Depending on your age and situation, the exam may be covered by RAMQ. Ask the clinic.$$,
 $$Have your eyes checked if your vision is blurry, you often get headaches when reading or your last exam was years ago.$$,
 array[$$Sudden loss of vision$$, $$Eye injury or a chemical in the eye$$, $$Flashes of light or a dark curtain across your vision$$],
 array['optometry'], 'synthetic'),

($$skin-rash$$, 'fr', $$Éruption cutanée$$,
 $$Les éruptions cutanées ont de nombreuses causes : irritation, allergie, eczéma ou infection.$$,
 $$Votre pharmacien peut vous conseiller pour une éruption légère. Si elle persiste, votre médecin de famille ou une clinique sans rendez-vous peut l'examiner.

Un dermatologue voit habituellement les patients sur référence d'un médecin.$$,
 $$Consultez si l'éruption s'étend, dure plus d'une semaine, fait très mal ou s'accompagne de fièvre.$$,
 array[$$Enflure du visage, des lèvres ou de la langue, ou difficulté à respirer : composez le 911$$, $$Éruption avec fièvre élevée et état général très altéré$$],
 array['pharmacy', 'family_medicine', 'walk_in', 'dermatology'], 'synthetic'),
($$skin-rash$$, 'en', $$Skin rash$$,
 $$Skin rashes have many causes: irritation, allergy, eczema or infection.$$,
 $$Your pharmacist can advise you on a mild rash. If it lasts, your family doctor or a walk-in clinic can take a look.

A dermatologist usually sees patients on a doctor's referral.$$,
 $$See someone if the rash spreads, lasts more than a week, is very painful or comes with a fever.$$,
 array[$$Swelling of the face, lips or tongue, or trouble breathing: call 911$$, $$Rash with a high fever and feeling very unwell$$],
 array['pharmacy', 'family_medicine', 'walk_in', 'dermatology'], 'synthetic'),

($$blood-tests$$, 'fr', $$Faire une prise de sang$$,
 $$Une prise de sang demande généralement une ordonnance (requête) d'un professionnel de la santé.$$,
 $$Dans le réseau public (CLSC, hôpital), les prélèvements sont gratuits avec votre carte d'assurance maladie, souvent sur rendez-vous. Les laboratoires privés sont plus rapides mais payants.

Lisez bien votre requête : certains examens demandent d'être à jeun. Apportez votre carte d'assurance maladie.$$,
 null,
 array[]::text[],
 array['blood_test', 'family_medicine'], 'synthetic'),
($$blood-tests$$, 'en', $$Getting a blood test$$,
 $$A blood test usually requires a requisition from a health professional.$$,
 $$In the public network (CLSC, hospital), blood tests are free with your health insurance card, often by appointment. Private labs are faster but you pay.

Read your requisition carefully: some tests require fasting. Bring your health insurance card.$$,
 null,
 array[]::text[],
 array['blood_test', 'family_medicine'], 'synthetic'),

($$sore-throat$$, 'fr', $$Mal de gorge$$,
 $$La plupart des maux de gorge sont causés par un virus et guérissent seuls en une semaine.$$,
 $$Boire, se reposer et utiliser des pastilles ou un médicament contre la douleur aide souvent. Votre pharmacien peut vous conseiller.

Une clinique sans rendez-vous ou votre médecin peut vérifier s'il s'agit d'une infection qui demande un traitement.$$,
 $$Consultez si le mal de gorge dure plus d'une semaine, est très douloureux avec de la fièvre ou revient souvent.$$,
 array[$$Difficulté à respirer ou à avaler sa salive$$, $$Bave ou voix étouffée avec une forte fièvre$$],
 array['pharmacy', 'walk_in', 'family_medicine'], 'synthetic'),
($$sore-throat$$, 'en', $$Sore throat$$,
 $$Most sore throats are caused by a virus and get better on their own within a week.$$,
 $$Drinking, resting and using lozenges or a pain medicine often help. Your pharmacist can advise you.

A walk-in clinic or your doctor can check whether it's an infection that needs treatment.$$,
 $$See someone if it lasts more than a week, is very painful with a fever or keeps coming back.$$,
 array[$$Trouble breathing or swallowing saliva$$, $$Drooling or a muffled voice with a high fever$$],
 array['pharmacy', 'walk_in', 'family_medicine'], 'synthetic'),

($$vaccination$$, 'fr', $$Se faire vacciner$$,
 $$Les vaccins protègent contre des maladies graves. Plusieurs sont offerts gratuitement au Québec.$$,
 $$Le vaccin contre la grippe est offert à l'automne dans les pharmacies et le réseau public. On peut souvent prendre rendez-vous sur Clic Santé.

Pour un voyage, consultez quelques semaines avant le départ : certains vaccins demandent plusieurs doses.$$,
 $$Vérifiez votre carnet de vaccination avec votre pharmacien, une infirmière du CLSC ou votre médecin.$$,
 array[$$Réaction allergique grave après un vaccin (enflure du visage, difficulté à respirer) : composez le 911$$],
 array['vaccination', 'pharmacy', 'nursing'], 'synthetic'),
($$vaccination$$, 'en', $$Getting vaccinated$$,
 $$Vaccines protect against serious diseases. Many are free in Quebec.$$,
 $$The flu vaccine is offered in the fall at pharmacies and in the public network. You can often book on Clic Santé.

For travel, plan a visit a few weeks before you leave: some vaccines need several doses.$$,
 $$Check your vaccination record with your pharmacist, a CLSC nurse or your doctor.$$,
 array[$$Severe allergic reaction after a vaccine (swollen face, trouble breathing): call 911$$],
 array['vaccination', 'pharmacy', 'nursing'], 'synthetic'),

($$pharmacist-services$$, 'fr', $$Ce que votre pharmacien peut faire$$,
 $$Le pharmacien est un professionnel de la santé facile à joindre, souvent sans rendez-vous.$$,
 $$Il répond à vos questions sur les médicaments, vérifie les interactions et vous conseille pour des problèmes de santé mineurs.

Au Québec, le pharmacien peut aussi, dans certaines situations, prolonger une ordonnance ou prescrire un traitement pour certaines conditions courantes. Demandez-lui ce qui s'applique à votre situation.$$,
 $$Parlez à votre pharmacien avant de prendre un nouveau médicament, même sans ordonnance.$$,
 array[]::text[],
 array['pharmacy'], 'synthetic'),
($$pharmacist-services$$, 'en', $$What your pharmacist can do$$,
 $$Your pharmacist is an easy-to-reach health professional, often with no appointment needed.$$,
 $$They answer questions about medications, check for interactions and advise you on minor health problems.

In Quebec, pharmacists can also, in some situations, extend a prescription or prescribe treatment for certain common conditions. Ask what applies to your situation.$$,
 $$Talk to your pharmacist before taking a new medication, even one without a prescription.$$,
 array[]::text[],
 array['pharmacy'], 'synthetic')
on conflict (slug, locale) do update set
  title = excluded.title, summary = excluded.summary, body = excluded.body,
  when_to_consult = excluded.when_to_consult, red_flags = excluded.red_flags,
  specialty_codes = excluded.specialty_codes, source = excluded.source;
