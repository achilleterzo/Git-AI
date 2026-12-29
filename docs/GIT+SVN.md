# Git + SVN ibrido

Immagino un'architettura in cui Git rimane responsabile della storia del progetto e SVN conserva gli asset binari versionati.

## Perché non solo GitHub con LFS

Per un progetto con molti asset i limiti di GitHub pesano: un file in Git normale non può superare i 100 MiB, il repository (`.git`) ha un massimo di 10 GB, e in LFS un file può arrivare a 2 GB su Free e Pro (4 GB su Team, 5 GB su Enterprise), con 10 GiB di spazio e di banda inclusi su Free e Pro (250 GiB su Team ed Enterprise). Limiti verificati il 29 dicembre 2026.

Con l'ibrido GitHub ospita solo codice e pointer; dimensioni e spazio degli asset dipendono dal server SVN. Sono limiti di GitHub, non di LFS: li eviterebbe anche un server LFS proprio, che però va installato e mantenuto.

## Architettura

| Contenuto       | Git     | SVN |
| --------------- | ------- | --- |
| Codice sorgente | ✓       |     |
| Configurazioni  | ✓       |     |
| Unity `.meta`   | ✓       |     |
| Texture e PSD   | Pointer | ✓   |
| Modelli FBX     | Pointer | ✓   |
| Audio e video   | Pointer | ✓   |
| Branch e commit | ✓       |     |

Un ipotetico pointer potrebbe essere:

```
{
  "provider": "svn",
  "path": "Assets/Characters/Hero.fbx",
  "revision": 1842,
  "size": 183746291,
  "sha256": "..."
}
```

Al checkout potrebbe recuperare direttamente quella specifica versione, senza scaricare l'intero repository SVN.

```
svn cat -r 1842 https://svn.example.com/assets/Assets/Characters/Hero.fbx@1842
```

Impostando SVN come fase preliminare della commit Git, stabilisci una dipendenza unidirezionale.

```
flowchart TD
    A[Modifiche locali] --> B[Planned Commits]
    B --> C{Asset SVN modificati?}
    C -->|Sì| D[Commit SVN]
    D --> E[Recupero revisione SVN]
    E --> F[Generazione pointer]
    F --> G[Commit Git sul branch corrente]
    C -->|No| G
    G --> H[Push Git]
```

Git diventa la fonte di verità sulla composizione del progetto. SVN mantiene la storia degli asset.

| Commit Git | Branch       | Asset    | Revisione SVN |
| ---------- | ------------ | -------- | ------------- |
| `a31bc2`   | main         | Hero.fbx | r1842         |
| `b72ef1`   | develop      | Hero.fbx | r1853         |
| `c93da4`   | experimental | Hero.fbx | r1867         |
| `d84ef2`   | main         | Hero.fbx | r1842         |

Il rollback consiste nel recuperare i riferimenti precedenti, anche quando SVN ha centinaia di revisioni successive.

Rimane da gestire il caso in cui SVN abbia completato la commit e Git fallisca, ma è sufficiente prevedere un'operazione riprendibile, riutilizzando la revisione già generata.

## Upload su SVN

Gli asset si caricano con `svnmucc put`, direttamente sul server e senza working copy. SVN non ha bisogno di conoscere i branch Git: SVN conserva le versioni fisiche, Git ne determina la genealogia logica attraverso i pointer.

| Branch Git   | Origine asset | Nuova revisione SVN |
| ------------ | ------------- | ------------------- |
| main         | r1842         | r1853               |
| experimental | r1842         | r1867               |
| main         | r1853         | r1872               |
| experimental | r1867         | r1891               |

- **Atomicità:** una sola invocazione di `svnmucc` per tutti gli asset della stessa Planned Commit, quindi un'unica revisione SVN.
- **Revisione nel pointer:** quella restituita dal proprio commit, non l'ultima del repository.
- **Concorrenza:** due upload sovrapposti sullo stesso percorso possono andare in conflitto, e Pulse deve riprovare in modo controllato. Due upload in momenti diversi passano entrambi: senza una revisione di base, `svnmucc` parte dall'ultima.
- **Tracciabilità:** il messaggio SVN riporta repository Git, branch e un identificativo univoco della Planned Commit, riutilizzato anche nel commit Git, per riconciliare le operazioni interrotte.

Il compromesso è l'efficienza dei delta binari di SVN quando si alternano versioni molto diverse dello stesso asset: riguarda spazio e prestazioni, non la coerenza.

## Checkout degli asset

Pulse scarica con `svn cat`, leggendo direttamente lo stream binario del processo: lo scrive in un file temporaneo e intanto calcola SHA-256 e dimensione. A mano, in Windows PowerShell, conviene invece `svn export`, perché la redirezione dell'output può corrompere i binari.

1. **File locale:** se ha modifiche non ancora pubblicate, ci si ferma e si chiede cosa fare, per non cancellare il lavoro di un artista.
2. **Cache:** se lo SHA-256 è già in locale, non serve scaricare.
3. **Download:** in un file temporaneo sullo stesso disco della destinazione, necessario per la rinomina atomica; in Unity fuori da `Assets`, così l'editor non lo importa.
4. **Verifica:** codice di uscita di `svn`, dimensione e hash. Se il download è interrotto o corrotto, l'asset esistente resta intatto.
5. **Sostituzione:** con una rinomina. Su Windows fallisce se Unity o Photoshop tengono aperto il file: si riprova, poi si avvisa senza toccare l'originale.

Con più asset si scaricano e verificano tutti prima di sostituire il primo. La sostituzione dell'insieme non è atomica, quindi Pulse deve saper riprendere da dove si è fermato.