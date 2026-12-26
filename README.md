# Dertig Hard

Web-app voor een 30 dagen hard challenge met vrienden. Zonder instellingen draait hij als demo met voorbeelddata.

## Live zetten (eenmalig)

1. Ga naar https://console.firebase.google.com en maak een project aan. Google Analytics mag uit.
2. **Authentication** > Sign-in method > zet **Email/Password** aan.
3. **Firestore Database** > Create database > productiemodus, regio in Europa (bijvoorbeeld `eur3`).
4. Firestore > tabblad **Rules** > plak de inhoud van `firestore.rules` > Publish. Sla dit niet over: deze regels beschermen jullie logs en bepalen wat op tijd is.
5. Project settings > Your apps > Web (`</>`) > registreer de app en kopieer het `firebaseConfig` object.
6. Zet dat object in `config.js`: `window.FIREBASE_CONFIG = { apiKey: "...", ... };`
7. Zet deze map in een GitHub-repo en kies Settings > Pages > Deploy from a branch > `main` / root. Een gratis account heeft hiervoor een openbare repo nodig.
8. Open de link van GitHub Pages, maak een account, start een groep en deel de uitnodiging.

## Pushmeldingen (optioneel, gratis)

Wie nog iets open heeft staan krijgt rond 19:30 en 21:30 een melding. GitHub verstuurt die en loopt soms een kwartier of meer uit.

1. Maak een sleutelpaar: `npx web-push generate-vapid-keys`.
2. Zet de publieke sleutel in `config.js` bij `PUSH_KEY`.
3. Firebase console > Project settings > Service accounts > Generate new private key. Je krijgt een JSON-bestand. **Dit bestand is geheim**: zet het nooit in de repo of in een chat.
4. GitHub-repo > Settings > Secrets and variables > Actions > maak drie secrets: `FIREBASE_SERVICE_ACCOUNT` (de hele inhoud van het JSON-bestand), `VAPID_PUBLIC` en `VAPID_PRIVATE`. Verwijder daarna het JSON-bestand van je computer.
5. Test via Actions > Herinnering > Run workflow.

Iedereen zet meldingen zelf aan op het tabblad Ik. Op een iPhone moet de app eerst op het beginscherm staan (iOS 16.4 of nieuwer).

## Spelregels

- Zes taken per dag: workout van 60 minuten (binnen of buiten), gezond eten, geen alcohol, 3,8 liter water, 10 pagina's lezen, voortgangsfoto.
- Op tijd gelogd: 10 punten. Te laat gelogd: 5. Niet gedaan of niet gelogd: -10. Aan te passen in `logic.js` (`PTS`).
- Winnaar: alles gedaan en alles op tijd. Geslaagd: alles gedaan, iets te laat gelogd.
- De servertijd telt. Offline gelogd telt pas als de telefoon weer verbinding heeft.
- Foto's zijn privé en blijven op het toestel, tenzij je ze per stuk deelt met de groep. Intrekken kan altijd.
- Inhalen kan tot 24 uur na dag 30.

## Ontwikkelen

`npm install`, `npm test` (puntentelling), `npm run test:rules` (databaseregels, Java nodig), `npm run build` (na een wijziging in `src/store-firebase.js`).
