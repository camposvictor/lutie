# Material de terceiros

**In English.** The [PolyForm Noncommercial license](LICENSE) covers only this project's code and
documentation. The 3D models, and the drawings and pictures made from them, are modified versions of the
Polybar System and Vampire Frame by Three Pieces Controllers, under
[CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). The fonts use the SIL Open Font
License 1.1; "Editor Sans" and "Silk Poster" are modified, renamed versions of Mona Sans and Londrina
Solid. The libraries in the site use the MIT license, and their notices ship with it in
`third-party-licenses.txt`. The rest of this page has the sources and details, in Portuguese.

A [PolyForm Noncommercial](LICENSE) cobre só o código e a documentação deste projeto. O que está aqui
mantém a própria licença. Consultas feitas em 23/12/2026. Este texto não é parecer jurídico.

## Modelos 3D

Autor: **Three Pieces Controllers**. Licença:
[Creative Commons Atribuição-NãoComercial-CompartilhaIgual 4.0 Internacional (CC BY-NC-SA 4.0)](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en).

| Kit | Uso aqui | Publicação oficial |
|---|---|---|
| Polybar System, kits Polybar Max | Braço, peças e os corpos Maverick (Stratocaster), Nomad (XPlorer), Renegade (Les Paul) e Wizard (Warlock) | [Printables](https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers), [MakerWorld](https://makerworld.com/en/models/1335281-polybar-system-3d-printed-guitar-controllers) |
| Polybar System, kits Polybar Mini | Versões curtas desses quatro corpos, para o cavaquinho | As mesmas: Mini e Max vêm no mesmo pacote |
| Vampire Frame - Polybar System | Corpo e ponta Machado Marceline | [Printables](https://www.printables.com/model/1465931-vampire-frame-polybar-system), [MakerWorld](https://makerworld.com/en/models/1945580-vampire-frame-polybar-system) |

Créditos do Polybar System, como o autor os publica: roadsidebomb (criador), Pits, GetRektRyan, Moose,
PossumOG, MerakiG23, HeuristicBishop e ptigad.

### Como a licença foi confirmada

| Kit | Fonte | Citação |
|---|---|---|
| Polybar System (Max e Mini) | Guia de montagem oficial, seção "Licensing and restrictions", PDF de 23/07/2025 | "distributed under the Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International License" |
| Polybar System (Max e Mini) | Página do MakerWorld, [cópia de 09/01/2026](https://web.archive.org/web/20260109095505/https://makerworld.com/en/models/1335281-polybar-system-3d-printed-guitar-controllers) | "Creative Commons Attribution-Noncommercial-Share Alike" |
| Vampire Frame | PDF gerado pelo Printables que acompanha o download, com data de publicação 14/10/2026 | "Creative Commons (4.0 International License) Attribution—Noncommercial—Share Alike" |
| Vampire Frame | Página do MakerWorld, [cópia de 02/11/2025](https://web.archive.org/web/20251102163958/https://makerworld.com/en/models/1945580-vampire-frame-polybar-system) | "Creative Commons Attribution-Noncommercial-Share Alike" |

**Não confirmado:** as páginas atuais do Printables e do MakerWorld recusaram a consulta automática,
então a licença exibida hoje não foi lida nelas. As cópias do MakerWorld não informam a versão; o
"4.0" vem do guia e do PDF. O Mini não tem aviso próprio: a conclusão vem do guia e da página do
pacote que o contém.

### O que mudou nos modelos

Os STL foram convertidos para GLB, posicionados, recortados, simplificados e comprimidos. Algumas
peças do braço foram alongadas, e corpo e alavanca da Marceline foram deslocados. As silhuetas em
`src/editor/silhouettes.ts` foram traçadas dessas malhas. Todo esse material é oferecido sob a
CC BY-NC-SA 4.0.

### Pode redistribuir os GLB convertidos e modificados?

**Sim, sem fim comercial.** A seção 2(a)(1) permite "produce, reproduce, and Share Adapted Material
for NonCommercial purposes only", e a 2(a)(4) permite mudar de formato. O guia do autor também aceita
remixes na internet, "provided you adhere to the same licensing terms". As condições são:

- dar crédito à Three Pieces Controllers, com link para a publicação e para a licença;
- manter os avisos do autor e dizer que as malhas foram modificadas;
- publicar os modelos modificados sob a CC BY-NC-SA 4.0 ou licença compatível (seção 3(b));
- não acrescentar restrições legais ou técnicas aos modelos;
- não sugerir vínculo com o autor nem aprovação dele.

O uso comercial dos modelos depende de autorização da Three Pieces Controllers. O titular deste
código não pode concedê-la.

### "Compartilhar pela mesma licença" alcança o código?

**Pela nossa leitura, não.** A seção 3(b) vale para "Adapted Material", ou seja, para o que deriva dos
modelos: GLB, silhuetas e imagens renderizadas deles. O código carrega os GLB como arquivos separados
e não deriva deles. Sobre coleções, a [Creative Commons diz](https://creativecommons.org/faq/) que
você pode escolher a licença do conjunto, mas "this does not change the license applicable to the
original material". Não encontramos uma resposta oficial para este caso exato.

## Fontes

Todas usam a [SIL Open Font License 1.1](https://openfontlicense.org). Ela permite distribuir as
fontes com o site, desde que o aviso e a licença acompanhem os arquivos e que a fonte não seja vendida
sozinha.

| Fonte | Arquivo | Aviso e licença |
|---|---|---|
| "Editor Sans", versão modificada da [Mona Sans](https://github.com/github/mona-sans) | `public/fonts/editor/editor-sans-latin.woff2` | `public/fonts/editor/OFL-MonaSans.txt` |
| "Silk Poster", versão modificada da [Londrina Solid](https://github.com/marcelommp/Londrina-Typeface) Black | `public/fonts/silk/silk-poster-black-latin.woff2` | `public/fonts/silk/OFL-LondrinaSolid.txt` |
| [Fira Sans](https://github.com/mozilla/Fira) ExtraBold Italic | `public/fonts/engraved-name/fira-sans-extrabold-italic-latin.woff2` | `public/fonts/engraved-name/OFL-FiraSans.txt` |

"Mona" e "Londrina Solid" são nomes reservados, e a licença não deixa uma versão modificada usá-los.
Como os arquivos são recortes latinos, as fontes foram renomeadas. O desenho das letras não mudou; os
detalhes estão no `ORIGIN.txt` de cada pasta.

## Bibliotecas incluídas no site

Lista tirada do build de produção. Todas declaram a licença MIT, que permite redistribuir, desde que o
aviso de direitos autorais e o texto da licença acompanhem as cópias.

| Biblioteca | Versão | Aviso |
|---|---|---|
| [@babel/runtime](https://github.com/babel/babel) | 7.29.20 | Copyright (c) 2014-present Sebastian McKenzie and other contributors |
| [@react-three/drei](https://github.com/pmndrs/drei) | 10.7.9 | Copyright (c) 2020 react-spring |
| [@react-three/fiber](https://github.com/pmndrs/react-three-fiber) | 9.8.2 | O pacote declara MIT, mas não traz o arquivo da licença |
| [its-fine](https://github.com/pmndrs/its-fine) | 2.1.1 | Copyright (c) 2022-2025 Poimandres |
| [react, react-dom, scheduler](https://github.com/facebook/react) | 19.3.1, 19.3.1, 0.28.0 | Copyright (c) Meta Platforms, Inc. and affiliates. |
| [react-use-measure](https://github.com/pmndrs/react-use-measure) | 2.1.7 | Copyright (c) 2019-2025 Poimandres |
| [suspend-react](https://github.com/pmndrs/suspend-react) | 0.1.3 | Copyright (c) 2021 Paul Henschel |
| [three](https://github.com/mrdoob/three.js) | 0.187.0 | Copyright © 2010-2026 three.js authors |
| [three-stdlib](https://github.com/pmndrs/three-stdlib) | 2.36.1 | Copyright (c) 2021-2023 Poimandres |
| [use-sync-external-store](https://github.com/facebook/react) | 1.7.0 | Copyright (c) Meta Platforms, Inc. and affiliates. |
| [zustand](https://github.com/pmndrs/zustand) | 5.1.1 | Copyright (c) 2019 Paul Henschel |

O three inclui o decodificador do [meshoptimizer](https://github.com/zeux/meshoptimizer), de Arseny
Kapoulkine, e o @react-three/fiber inclui o react-reconciler, da Meta. Os dois também usam a licença
MIT.

O build junta os avisos e os textos completos em `third-party-licenses.txt` (`licenseNotices`, em
`vite.shared.ts`), e a tela tem um link para esse arquivo.

As ferramentas usadas só no desenvolvimento não vão para o site e não estão nesta lista.
