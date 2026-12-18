import { expect, test, type Page } from '@playwright/test'
import { addAccount, addTransaction, mockExternalApis, openPage, signUp } from './helpers'
import { mockMarket } from './market-fixtures'

/**
 * Acessibilidade básica de todas as telas, sem dependências extras: todo controle visível tem nome acessível,
 * cada página tem um único h1, o idioma está certo, não há ids repetidos nem referências ARIA quebradas,
 * imagens têm alt e nenhum tabindex positivo bagunça a ordem do teclado.
 */
const ROLES = ['button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'spinbutton', 'switch', 'tab', 'slider', 'menuitem'] as const

async function audit(page: Page, where: string) {
  const problems = await page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.lang !== 'pt-BR') out.push('<html> sem lang="pt-BR"')
    if (!document.title.trim()) out.push('página sem <title>')
    const ids = new Map<string, number>()
    for (const el of document.querySelectorAll('[id]')) ids.set(el.id, (ids.get(el.id) ?? 0) + 1)
    for (const [id, n] of ids) if (n > 1) out.push(`id repetido: #${id} (${n} vezes)`)
    for (const el of document.querySelectorAll('[aria-labelledby], [aria-describedby], [aria-controls]')) {
      for (const attr of ['aria-labelledby', 'aria-describedby', 'aria-controls']) {
        for (const ref of (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)) {
          if (!document.getElementById(ref)) out.push(`${attr}="${ref}" aponta para um id que não existe`)
        }
      }
    }
    for (const img of document.querySelectorAll('img:not([alt])')) out.push(`imagem sem alt: ${img.getAttribute('src') ?? ''}`)
    for (const el of document.querySelectorAll('[tabindex]')) {
      if (Number(el.getAttribute('tabindex')) > 0) out.push(`tabindex positivo em <${el.tagName.toLowerCase()}>`)
    }
    return out
  })
  expect(problems, where).toEqual([])
  await expect(page.getByRole('heading', { level: 1 }), `${where}: um único h1`).toHaveCount(1)
  for (const role of ROLES) {
    // getByRole ignora o que está escondido (gaveta fechada, painéis recolhidos)
    const controls = page.getByRole(role)
    const total = await controls.count()
    for (let i = 0; i < total; i++) {
      await expect(controls.nth(i), `${where}: ${role} nº ${i + 1} sem nome acessível`).toHaveAccessibleName(/\S/)
    }
  }
}

test.beforeEach(async ({ page }) => {
  await mockExternalApis(page)
  await mockMarket(page)
})

test('telas públicas: login, cadastro, termos e privacidade', async ({ page }) => {
  await page.goto('/login')
  await audit(page, 'login')
  await page.getByRole('button', { name: 'Criar conta', exact: true }).click()
  await audit(page, 'cadastro')
  await page.goto('/termos')
  await audit(page, 'termos')
  await page.goto('/privacidade')
  await audit(page, 'privacidade')
})

test('todas as páginas do app, com dados', async ({ page }) => {
  test.setTimeout(120_000)
  await signUp(page)
  await openPage(page, 'Contas')
  await addAccount(page, { name: 'Conta corrente' })
  await openPage(page, 'Transações')
  await addTransaction(page, { type: 'Despesa', description: 'Mercado', amount: '120' })
  for (const name of ['Visão geral', 'Transações', 'Recorrentes', 'Contas', 'Planejamento', 'Investimentos', 'Mercado', 'Notícias', 'Relatórios', 'Calculadoras', 'Configurações']) {
    await openPage(page, name)
    await audit(page, name)
  }
  await page.goto('/ativos/PETR4')
  await expect(page.getByRole('heading', { level: 1, name: 'PETR4' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Proventos' })).toBeVisible()
  await audit(page, 'ativo')
  await page.goto('/importar')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await audit(page, 'importar')
  await page.goto('/convite?casa=x&codigo=y')
  await expect(page.getByText('Este convite não vale mais')).toBeVisible()
  await audit(page, 'convite inválido')
  // painel de alertas e gaveta do celular abertos
  await page.getByRole('button', { name: /^Alertas/ }).first().click()
  await expect(page.getByRole('dialog', { name: 'Alertas' })).toBeVisible()
  await audit(page, 'painel de alertas')
  await page.keyboard.press('Escape')
  // janelas globais: busca rápida, lançamento rápido e acessibilidade
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox', { name: 'Buscar páginas, ações e ativos' }).fill('in')
  await audit(page, 'busca rápida')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+N')
  await expect(page.getByRole('dialog', { name: 'Novo lançamento' })).toBeVisible()
  await audit(page, 'lançamento rápido')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Alt+Shift+A')
  await expect(page.getByRole('dialog', { name: 'Acessibilidade' })).toBeVisible()
  await audit(page, 'painel de acessibilidade')
})

test('acessibilidade na tela de login: o painel abre, a escolha vale na hora e continua depois de recarregar', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Acessibilidade' }).click()
  const panel = page.getByRole('dialog', { name: 'Acessibilidade' })
  await expect(panel).toBeVisible()
  await panel.getByRole('group', { name: 'Tamanho do texto' }).getByRole('button', { name: /Maior/ }).click()
  await panel.getByRole('switch', { name: 'Alto contraste' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-text', '130')
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
  await page.reload()
  // aplicado antes da primeira pintura (theme-init.js), sem depender do React
  await expect(page.locator('html')).toHaveAttribute('data-text', '130')
  await expect(page.locator('html')).toHaveAttribute('data-contrast', 'high')
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
})

test('celular: gaveta de menu aberta', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await signUp(page)
  await page.getByRole('button', { name: 'Abrir menu' }).click()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible()
  await audit(page, 'gaveta do celular')
})
