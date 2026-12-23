# Lutiê

**Luteria de plástico. Monte em 3D a sua guitarra de Clone Hero.**

### [Abrir o Lutiê no navegador](https://camposvictor.github.io/lutie/)

[![Guitarra montada em 3D no Lutiê](docs/images/editor.jpg)](https://camposvictor.github.io/lutie/)

*[Read in English](README.md)*

## O que é

[Clone Hero](https://clonehero.net) é um jogo de ritmo gratuito que se joga com um controle em forma
de guitarra. Há quem imprima o próprio controle em 3D, com kits abertos como o
[Polybar System](https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers).
São muitas peças e muitas cores, e só dá para ver o conjunto depois de imprimir tudo.

O Lutiê mostra a guitarra antes. Você escolhe o formato e as cores no navegador, gira o modelo em 3D
e sai com uma imagem, um resumo das peças e um link que abre a mesma guitarra. É gratuito, funciona
no computador e no celular e não pede cadastro.

## Para que serve

- **Vai imprimir a sua:** decida as cores antes de gastar filamento e use o resumo como lista.
- **Vai encomendar de alguém:** mande o link em vez de explicar cada peça por mensagem.
- **Só quer brincar:** monte, dê um nome e mostre para os amigos.
- **Desenvolve:** estude ou adapte um configurador 3D completo, feito com React e three.js.

## O que dá para mudar

| | Opções |
|---|---|
| Tamanho | Guitarra ou cavaquinho, a versão de braço curto |
| Corpo | Stratocaster, XPlorer, Les Paul, Warlock ou Machado Marceline (este só na guitarra); sólido ou vazado |
| Headstock | O de qualquer um dos cinco modelos, ou nenhum |
| Cores | Duas cores principais, ou uma cor para cada uma das 16 partes |
| Botões do braço | As cinco cores do jogo, uma cor só ou translúcidos com LED |
| Nome | Até 15 letras no braço; o cavaquinho não tem espaço para ele |

A tela tem dois temas, Palco e Cartaz, e fala seis idiomas: 🇺🇸 inglês, 🇧🇷 português, 🇪🇸 espanhol,
🇫🇷 francês, 🇩🇪 alemão e 🇮🇹 italiano. O idioma segue o do navegador, e quem não tem nenhum deles vê em
inglês. Dá para trocar pela bandeira na tela ou pelo endereço, com `?lang=` e `en`, `pt`, `es`, `fr`,
`de` ou `it`.

| Palco | Cartaz |
|---|---|
| ![Tela final no tema Palco](docs/images/final-stage.jpg) | ![Tela final no tema Cartaz](docs/images/final-poster.jpg) |

O Lutiê não vende guitarras e não gera arquivos para impressão. Para imprimir, baixe os originais na
página do autor dos modelos.

**Código aberto para uso não comercial.** Uso comercial só com autorização. Veja
[Licenças](#licenças).

## Como rodar

Precisa de [Node.js](https://nodejs.org) 22.12 ou mais novo e [pnpm](https://pnpm.io) 10.

```sh
pnpm install
pnpm dev
```

| Comando | O que faz |
|---|---|
| `pnpm check` | Tipos, lint, formato e testes unitários |
| `pnpm build` | Gera o site em `dist/` |
| `pnpm preview` | Serve o `dist/` localmente |
| `pnpm build:shop` | Gera a loja fictícia dos testes em `dist-shop/` |
| `pnpm e2e --project="behaviour-*" --project="site-*"` | Testes de navegador sobre os dois builds; precisa do Chrome |

A organização das pastas e as regras do código estão em [CLAUDE.md](CLAUDE.md).

## Como publicar a sua cópia

O workflow [`site.yml`](.github/workflows/site.yml) confere cada pull request e publica a branch
`main` no GitHub Pages. Na sua cópia do repositório, abra **Settings > Pages** e escolha **GitHub
Actions** como origem. O endereço é descoberto sozinho.

Para publicar em outro lugar, rode `SITE_URL=https://seu-endereco/ pnpm build` e envie a pasta
`dist/`. `SITE_URL` libera o site para os buscadores e cria a prévia dos links em redes sociais.

## Como traduzir

As frases estão em português nos componentes, dentro de `t("...")`. As traduções ficam em
[`src/design/messages`](src/design/messages). Para um idioma novo, copie `en.ts`, traduza os valores
e acrescente o idioma em [`language.ts`](src/design/language.ts) e a bandeira em
[`Flag.tsx`](src/editor/Flag.tsx). O `pnpm check` acusa frase faltando ou sobrando. Se um destes é o
seu idioma e algo soa estranho, a correção é muito bem-vinda.

## Como uma loja adapta

O projeto público vem sem marca e sem preços. Uma loja mantém um projeto próprio, com este como
submódulo ou pasta, e monta o editor com a configuração dela:

```tsx
mountEditor(root, { shop, finalAction, catalog, drawings });
```

| Opção | O que muda | Onde está o tipo |
|---|---|---|
| `shop` | Nome, idioma, logo, link da marca, link "Sobre o projeto", contatos, preços, modo de cores, guitarra de abertura, tema e nome da imagem | `src/design/shop.ts` |
| `finalAction` | O que a pessoa faz com a guitarra pronta; o padrão copia o resumo e compartilha | `src/editor/finalAction.ts` |
| `catalog` | Corpos, headstocks, nomes e exemplos da loja | `src/design/catalog/extend.ts` |
| `drawings` | Desenhos desses modelos nos botões e nas miniaturas | `src/editor/silhouettes.ts` |

`updatePrices` troca os preços com a página aberta. Os arquivos 3D da loja entram por cima dos daqui
com `layeredPublic`, de `vite.shared.ts`. Há um exemplo completo, com uma loja fictícia, em
[tests/shop](tests/shop).

Uma loja que vende precisa de **duas autorizações**: a do titular deste código e a da Three Pieces
Controllers, dona dos modelos 3D. Uma não substitui a outra.

## Limites dos modelos

- São cinco corpos: Stratocaster, XPlorer, Les Paul, Warlock e Machado Marceline. Todos vêm de kits
  publicados pela Three Pieces Controllers.
- As malhas foram convertidas, simplificadas e ajustadas para a tela. **Não servem para imprimir**:
  para isso, baixe os arquivos originais na página do autor.
- Medidas, encaixes e cores são uma prévia. A peça impressa pode ficar diferente.
- Os STL originais não estão no repositório. Só quem for refazer os modelos precisa deles; o
  caminho é passado aos scripts de `pipeline/`.

## Licenças

| Parte | Licença |
|---|---|
| Código e documentação | [PolyForm Noncommercial 1.0.0](LICENSE) |
| Modelos 3D em `public/models/` e desenhos e imagens feitos deles | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt-br) |
| Fontes em `public/fonts/` | SIL Open Font License 1.1 |
| Dependências | As de cada projeto |

A PolyForm não se aplica aos modelos, às fontes nem às dependências. Os detalhes estão em
[THIRD_PARTY.md](THIRD_PARTY.md).

Titular do código: **Victor Hugo**. Quem compartilhar o projeto precisa manter este aviso:

> Required Notice: Copyright 2026 Victor Hugo

### O que pode

Em resumo, sem substituir o texto da licença: estudar, usar em projeto pessoal, modificar e
compartilhar, sem fim comercial e mantendo a licença e os avisos. A licença também libera o uso por
escolas, entidades beneficentes, órgãos públicos e instituições públicas de pesquisa.

### Uso comercial

Quer usar em uma loja ou em um serviço pago? Abra uma issue neste repositório contando quem vai usar
e para quê. A issue é pública: não coloque dados pessoais nem valores. Abrir o pedido não autoriza o
uso; a autorização só vale por escrito.

Essa autorização cobre apenas o código. Para os modelos 3D, fale com a Three Pieces Controllers.

## Créditos

- **Modelos 3D:** Polybar System e Vampire Frame, de
  [Three Pieces Controllers](https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers),
  modificados neste projeto. O Polybar System foi criado por roadsidebomb, com os colaboradores
  listados em [THIRD_PARTY.md](THIRD_PARTY.md).
- **Fontes:** Fira Sans e versões modificadas e renomeadas da Mona Sans e da Londrina Solid.

Projeto independente, sem vínculo com a Three Pieces Controllers nem com o Clone Hero, e sem
aprovação deles. Nomes de guitarras e de personagens pertencem aos respectivos donos e só identificam
os formatos.

## Contribuir

Leia [CONTRIBUTING.pt-BR.md](CONTRIBUTING.pt-BR.md) antes de abrir um pull request.
