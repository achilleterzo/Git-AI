# Git, asset e dati su più provider con una CLI indipendente

Proposta per il PoC. Questa nota sviluppa l’idea di Git + SVN ibrido. I comandi e il formato dei dati sono proposte da validare.

## Un repository, strumenti diversi

Un grafico aggiorna Hero.fbx da Pulse. Uno sviluppatore recupera il modello dal terminale e un altro corregge uno script da VS Code senza scaricare un solo asset. La build deve poter ricostruire la stessa scena anche su una macchina dove nessuno ha mai installato Pulse.

Per questo distribuirei il motore come CLI installabile da npm. Pulse sarebbe uno dei client. Chi preferisce il proprio IDE, una shell o un altro client Git conserva il proprio flusso di lavoro.

**Il team sceglie una volta come rappresentare gli asset nel repository. Ogni sviluppatore decide quali scaricare, quando sincronizzarli e con quale interfaccia.** Per gli asset `pinned` lo stesso commit deve restituire gli stessi byte. Per quelli `latest` il team accetta che il contenuto cambi nel tempo.

| Profilo                | Cosa installa                           | Come lavora                                                                                         |
| ---------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Solo codice            | Git                                     | Clona, modifica e pubblica il codice. Può leggere i riferimenti senza accesso agli archivi esterni. |
| Sviluppatore con asset | CLI, Git e adapter necessari            | Recupera solo i percorsi che usa e prepara le modifiche dalla shell.                                |
| Artista                | Pulse e adapter per i propri asset      | Modifica gli originali. Pulse coordina le Planned Commits.                                          |
| Build automatica       | CLI, Git e adapter richiesti dal target | Verifica le dipendenze e ricostruisce i file senza interazione.                                     |

Un clone con il solo Git resta utilizzabile per il codice. Per aprire una scena Unity completa occorrono gli asset e le relative autorizzazioni. Chi lavora sui binari deve usare il motore direttamente o attraverso un’integrazione.

## Cosa finisce in Git

Git conserva codice, configurazioni, file Unity `.meta`, regole condivise e puntatori. Ogni puntatore sceglie un provider e una politica di recupero. Lo stesso commit può riunire modelli su Unity Version Control (UVCS), texture su S3, audio su SVN e dataset su un archivio interno. Git conserva la storia comune che sviluppatori e agenti possono consultare anche senza scaricare i binari.

Per il primo prototipo propongo un file di riferimento per asset in una cartella separata. Per esempio, a `Assets/Characters/Hero.fbx` corrisponde `.assets/refs/Assets/Characters/Hero.fbx.json`.

### Provider e dipendenze per puntatore

Il modello richiede una texture. Il primo puntatore identifica un changeset UVCS, il secondo una versione S3. Ogni oggetto dell’esempio vive in un file distinto. I valori degli hash sono segnaposto.

```json
[
  {
    "version": 1,
    "target": "Assets/Characters/Hero.fbx",
    "provider": "uvcs",
    "remote": "studio-art",
    "source": { "path": "/Characters/Hero.fbx", "changeset": 1842 },
    "requires": { "adapter": "uvcs@1", "capabilities": ["readRevision"] },
    "dependsOn": ["Assets/Textures/Hero.png"],
    "size": 183746291,
    "sha256": "<hash del modello>"
  },
  {
    "version": 1,
    "target": "Assets/Textures/Hero.png",
    "provider": "s3",
    "remote": "studio-textures",
    "source": { "key": "hero/albedo.png", "versionId": "v27" },
    "requires": { "adapter": "s3@1", "capabilities": ["readVersion"] },
    "dependsOn": [],
    "size": 5242880,
    "sha256": "<hash della texture>"
  }
]
```

- `provider` seleziona il tipo di archivio. `remote` identifica l’istanza logica e `source` fissa la versione nel formato del provider. Le regole per estensione suggeriscono il provider solo alla prima registrazione.
- `requires` dichiara il contratto minimo per leggere quel puntatore. Il catalogo locale degli adapter associa nome e versione a client, librerie, configurazione e modalità di autenticazione. Per scrivere, il motore verifica anche le capacità di pubblicazione e gli eventuali lock richiesti. Il repository non può impartire comandi di installazione.
- `dependsOn` elenca altri puntatori per percorso di destinazione. Il motore li legge dallo stesso albero Git, anche durante un ripristino storico. Il provider della texture si ricava dal suo puntatore. Evitiamo così due copie dello stesso dato.

| Provider      | Versione da registrare                          | Dipendenze operative previste                                                                      |
| ------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| SVN           | Percorso e revisione della transazione          | `svn` in lettura, `svnmucc` per pubblicare                                                         |
| UVCS          | Percorso e changeset nel repository configurato | Client `cm`, workspace per il check-in e verifica delle regole di lock                             |
| S3 | Chiave e, quando richiesto, VersionId o hash | SDK S3 e permessi coerenti con la politica scelta |
| Archivio dati | ID del dataset e snapshot immutabile            | Adapter specifico capace di restituire gli stessi byte nel tempo                                   |

Prima di scaricare, la CLI espande le dipendenze transitive, elimina i duplicati e segnala riferimenti mancanti, cicli e destinazioni in conflitto. Accetta solo percorsi locali interni al progetto. Controlla la cache e verifica i requisiti per le sole operazioni ancora necessarie. Se manca l’accesso a S3, indica la catena `Hero.fbx → Hero.png → studio-textures` prima di modificare i file. Un archivio audio SVN estraneo alla selezione può restare offline.

Un cambio di provider richiede un nuovo puntatore dopo la verifica della copia. Per gli asset fissati, le vecchie revisioni Git continuano a usare il provider originale. Il piano di conservazione deve coprire anche le versioni storiche.

Git ignora il binario locale tramite regole condivise e versiona il riferimento. Così un checkout ordinario non scrive JSON dentro un FBX e la CLI può controllare l’originale prima di sostituirlo. Un cherry-pick porta con sé il riferimento. Se cambia anche il relativo `.meta`, va incluso nella stessa modifica logica.

Il compromesso è concreto. Git da solo non segnala le modifiche ai binari ignorati. Dopo un cambio di branch esterno può rimanere sul disco il modello del branch precedente. La CLI deve rilevarlo e Pulse deve includere il suo stato nel monitor. Prima di aprire Unity o costruire una build si esegue la sincronizzazione. Gli hook locali sono facoltativi. Per un progetto già versionato serve una migrazione esplicita dei binari tracciati. Aggiungere regole a `.gitignore` non li rimuove dall’indice o dalla storia pregressa.

## Sorgenti e artefatti distribuiti

Il grafico conserva `Hero.psd` su SVN. Il gioco usa `Hero.png`, esportata su S3. Finché tutti i branch condividono la stessa texture, basta una chiave stabile. Se domani cambia il colore della divisa, una vecchia build deve mostrare il colore di allora o quello nuovo? La risposta appartiene al singolo puntatore.

### Politiche per puntatore

| Pubblicazione (`policy`) | Comportamento |
| --- | --- |
| `versioned` | Conserva il riferimento alla revisione, al changeset o al VersionId assegnato dal provider. |
| `immutable` | Usa una chiave derivata dallo SHA-256. Riutilizza l’oggetto se i byte coincidono. A contenuto diverso corrisponde una nuova chiave. |
| `overwrite` | Aggiorna una chiave stabile condivisa dai branch. Solo chi pubblica per quel canale può sovrascriverla. |

Il recupero si configura separatamente. `pinned` richiede la versione o l'hash del commit. `latest` legge il contenuto corrente della chiave. Gli esempi precedenti senza politica esplicita assumono `versioned` e `pinned`.

Tratto `regenerable` come proprietà dell’artefatto. Può valere sia per una chiave immutabile sia per una riscrivibile. Il campo `fallback` indica quando ricostruirlo. In questo modo una texture può usare `overwrite` e mantenere una via di recupero per le build storiche.

### Una texture condivisa fra branch

```json
{
  "version": 1,
  "target": "Assets/Textures/Hero.png",
  "provider": "s3",
  "remote": "studio-textures",
  "source": { "key": "textures/hero.png" },
  "requires": { "adapter": "s3@1", "capabilities": ["readObject"] },
  "policy": "overwrite",
  "resolve": "latest",
  "regenerable": true,
  "fallback": "onMissing",
  "recipe": {
    "inputs": ["Sources/Hero.psd"],
    "exporter": "studio-png@1.2.0",
    "settings": "Export/Hero.json"
  }
}
```

`Sources/Hero.psd` ha un puntatore autonomo, per esempio su SVN a r1842. La ricetta usa la configurazione dello stesso commit Git. A differenza di `dependsOn`, gli input della ricetta servono soltanto durante l’esportazione. Chi scarica la PNG non deve installare SVN né ottenere accesso ai PSD. Se manca l’oggetto, la CLI può delegare la ricostruzione a una macchina autorizzata. Se mancano accessi o strumenti, segnala la dipendenza e conserva l’originale locale.

### Cache, storia e spazio occupato

- Con `latest` la CLI ricontrolla il remote a ogni sincronizzazione, anche a cache calda. Registra nel manifest locale hash e dimensione effettivi e verifica il trasferimento con un checksum attendibile. Offline indica che la copia è in cache e che la sua attualità è sconosciuta. Una sovrascrittura diventa visibile a tutti i branch anche se il successivo commit Git fallisce. Per una release riproducibile, fissare l’intera catena di dipendenze.
- Con `overwrite` e `pinned` servono hash e dimensione attesi, oltre a una copia storica recuperabile oppure a una ricetta riproducibile con `fallback: onMissingOrMismatch`. Se la ricostruzione produce byte diversi, la build si ferma. Una ricostruzione storica resta locale per evitare di sovrascrivere la texture corrente degli altri branch.
- Con chiavi per hash, cinquanta branch che condividono la stessa texture occupano un solo oggetto. Cinquanta esportazioni diverse ne occupano fino a cinquanta. La pulizia deve preservare le versioni richieste da commit e release protetti, salvo ricostruzione verificata. Per gli artefatti rigenerabili si può prevedere una scadenza.
- Su [Amazon S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/versioning-workflows.html) il versionamento si configura per bucket. Anche con `overwrite`, un bucket versionato conserva le versioni precedenti. Per limitare lo spazio usare un bucket di distribuzione senza versionamento oppure regole Lifecycle mirate alle versioni non correnti. Il puntatore dichiara il comportamento richiesto e l’adapter verifica che lo storage lo consenta.

## Configurazione per sviluppatore

Il team versiona gli alias, le identità degli archivi e le regole di selezione. Ogni sviluppatore configura endpoint, credenziali, adapter, percorsi e automatismi locali. Prima di pubblicare, il motore controlla che l’endpoint corrisponda all’archivio atteso. Chi legge solo codice o metadati non deve configurare alcun provider.

La cache può essere condivisa fra copie locali dello stesso utente. Ogni worktree conserva separatamente il proprio manifest, l’hash dell’ultima versione installata e il registro delle operazioni sospese. Le credenziali restano fuori da Git e dai log.

## Uso da terminale

Uso `git-assets` come nome illustrativo della CLI distribuibile tramite npm. Nome del pacchetto e disponibilità restano da verificare.

```sh
# npm install -g nome-del-pacchetto
git assets init
git assets remote add studio-art --provider uvcs
git assets remote add studio-textures --provider s3
git assets track "*.fbx" --remote studio-art
git assets track "*.png" --remote studio-textures
```

Il team configura il tracciamento una volta. Chi clona il progetto configura il proprio accesso e sceglie cosa recuperare.

```sh
git assets status
git assets doctor Assets/Characters/Hero.fbx --json
git assets fetch Assets/Characters
git assets sync Assets/Characters/Hero.fbx
git assets prepare Assets/Characters/Hero.fbx
git diff --cached
git commit -m "feat(hero): update character model"
git push
```

`fetch` popola solo la cache. `sync` materializza i file richiesti dal commit corrente. `prepare` pubblica gli asset selezionati su SVN e mette i riferimenti nell’indice. Lo sviluppatore può completare il commit dal suo client Git, controllando prima cosa include. Una scorciatoia `git assets commit` può coordinare tutta la sequenza.

Prevederei anche `restore --source <commit> <path>` per recuperare una versione storica come modifica locale, `verify` per controllare i contenuti, `resume` per riprendere un’operazione e `cache prune` per liberare spazio senza eliminare dati necessari al recupero.

## Prima i provider, poi Git

1. Il motore registra branch, commit di partenza, insieme dei file e identificativo univoco dell’operazione. Prepara copie stabili degli asset selezionati e ne calcola dimensione e SHA-256.
2. Il motore verifica le dipendenze sull’albero previsto dal piano, raggruppa i file per provider e archivio e controlla i permessi prima di pubblicare. Su SVN raggruppa i `put` in una sola transazione per repository. Su UVCS acquisisce il changeset e su S3 registra chiave, hash e VersionId se disponibile. Un piano di solo codice salta questa fase.
3. Registra nel diario la risposta di ciascun provider e verifica gli oggetti appena pubblicati prima di preparare i puntatori. Una lettura successiva di HEAD o della versione più recente potrebbe riferirsi al lavoro di un collega.
4. Prima di aggiornare l’indice ricontrolla branch, base e selezione. Se sono cambiati, sospende l’operazione. Le modifiche successive agli asset devono restare visibili. Il motore preserva lo staging estraneo al piano.
5. Il client crea il commit Git con i riferimenti e gli altri file previsti. Pulse ripete la sequenza per ciascuna Planned Commit, aggiornando la base dopo ogni successo. Il push resta una decisione separata.

Nessuna transazione globale lega i provider. Se UVCS completa il check-in e S3 fallisce, il diario conserva il changeset. Il motore lascia invariato l’indice Git e riprende dalla texture dopo aver verificato piano e contenuti. Se l’esito di un upload è incerto, cerca l’ID dell’operazione dove il provider lo permette. Se non può riconciliare il risultato, chiede conferma.

### Pubblicazione dal client nativo

Un artista può pubblicare direttamente da UVCS. Con `git assets adopt --remote studio-art --changeset 1842 --branch experimental` il responsabile associa una versione già esistente al branch Git scelto. La CLI mostra i file interessati, verifica contenuti e dipendenze e prepara i puntatori senza ripetere l’upload. Senza associazione esplicita il changeset resta nel provider. Un agente può proporre la modifica, lasciando al team la decisione di includerla nella storia Git.

### Esempio SVN

Il messaggio SVN riporta progetto, branch e ID operazione. La CLI può aggiungere lo stesso ID come trailer Git quando gestisce il commit. Con un client esterno la riconciliazione usa anche riferimenti, revisioni e hash effettivamente registrati.

### Due branch modificano Hero.fbx

`main` ed `experimental` partono da r1842. Il secondo pubblica r1867. Il grafico su `main` continua a lavorare sulla propria copia di r1842 e pubblica r1872. Il riferimento di `experimental` resta a r1867. SVN conserva entrambe le versioni sullo stesso percorso. Git descrive da quale stato deriva ciascuna modifica.

Con `svnmucc put` senza base esplicita, upload successivi possono procedere sull’ultima revisione disponibile. Se due transazioni si sovrappongono e SVN segnala un conflitto, il motore rivaluta l’operazione prima di riprovare. Se manca la risposta del server, cerca prima l’ID nel log SVN e verifica i contenuti. In caso di esito incerto si ferma. Se fallisce solo Git riutilizza la revisione già acquisita.

La precedenza evita di pubblicare riferimenti prima degli asset. Rimangono due transazioni distinte. Un merge Git che presenta due versioni concorrenti dello stesso binario richiede una scelta esplicita dell’intero riferimento. Mai combinare automaticamente la revisione di una versione con l’hash dell’altra.

## Recupero senza perdere il lavoro locale

1. Confrontare il file su disco con l’ultimo hash installato e con quello richiesto. Se coincide con la destinazione è già pronto. Se contiene modifiche locali o ha origine sconosciuta, fermarsi e offrire una scelta. Distinguere un file mai scaricato da una cancellazione locale.
2. Cercare il contenuto per SHA-256 nella cache immutabile. Copiarlo in staging senza hard link verso il file di lavoro.
3. Se manca, recuperare il contenuto risolto per questa operazione in un file temporaneo sul volume della destinazione, fuori da `Assets`. Per SVN, per esempio, dalla radice del progetto in PowerShell, con la directory temporanea già creata:

```powershell
svn export -r 1842 "https://svn.example.com/assets/Assets/Characters/Hero.fbx@1842" ".assets-local/staging/Hero-1842.tmp"
```

4. Controllare esito del comando, dimensione e SHA-256. Verificare anche i contenuti ottenuti dalla cache. Con più file completare tutte le verifiche prima della prima sostituzione.
5. Ricontrollare destinazione e riferimento subito prima della sostituzione. Usare una rinomina atomica dove supportata. Se un’applicazione impedisce la sostituzione, limitare i tentativi e avvisare. Conservare una copia recuperabile dell’originale per coprire anche scritture concorrenti fra controllo e rinomina.
6. Registrare ogni passaggio. La sostituzione di più file non è atomica. Dopo un’interruzione il motore deve poter riprendere o ripristinare il gruppo. Lo stesso criterio vale per rinomine, rimozioni, rollback e cherry-pick.

## Integrazione con Pulse e altri client

Il nucleo gestisce riferimenti, cache, verifiche e registro. Un adapter Git legge branch e indice, gli adapter dei provider risolvono i requisiti, leggono le versioni e pubblicano i contenuti. La CLI espone risultati JSON su stdout, progressi su stderr e codici di uscita distinti per conflitto locale, accesso negato, verifica fallita e operazione sospesa.

```sh
git assets status --json
git assets fetch Assets/Characters --json --progress
git assets sync --all --non-interactive
```

Pulse combina lo stato Git e quello degli asset nelle Planned Commits. La pubblicazione sui provider precede la creazione del commit Git. Un workflow PostPush arriverebbe troppo tardi. Gli altri client possono usare gli stessi comandi senza dipendere da Pulse. Per la CI, ogni situazione che richiede una scelta interrompe la build con una diagnosi leggibile.

## Prova decisiva

Usare tre cloni dello stesso progetto. Nel primo un artista pubblica da Pulse. Nel secondo uno sviluppatore senza Pulse cambia branch, recupera un solo modello e ne pubblica una variante dalla CLI. Nel terzo, con il solo Git, un collega modifica il codice e verifica che i riferimenti restino intatti. Aggiungere una build pulita che recuperi modello UVCS e texture S3 senza installare SVN. Ripetere con la texture in cache, poi con credenziali mancanti e cache vuota.

Ripetere la prova con upload sovrapposti, risposta SVN persa, cambio branch fra upload e commit, file aperto in Photoshop, cache corrotta e interruzione a metà sincronizzazione. Il test passa se ogni riferimento `pinned` ricostruisce i byte attesi, `latest` rileva una sovrascrittura anche a cache calda e nessun lavoro locale va perso.

Prima di stabilizzare il formato, confrontare questa soluzione con un transfer agent Git LFS su SVN. LFS offre pointer standard e richiede un’associazione stabile tra oggetto e revisione. Il prototipo con riferimenti separati privilegia l’adozione per singolo sviluppatore e il recupero selettivo. Misurare anche spazio SVN e tempi di trasferimento alternando asset molto divergenti.