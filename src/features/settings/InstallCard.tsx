import { CheckCircle2, Download } from 'lucide-react'
import { useState } from 'react'
import { Button, Card } from '@/components/ui/primitives'
import { promptInstall, useInstallState } from '@/lib/pwa'

export function InstallCard() {
  const state = useInstallState()
  const [declined, setDeclined] = useState(false)
  return (
    <Card title="Aplicativo">
      {state === 'installed' ? (
        <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} aria-hidden /> O FinDash está instalado neste aparelho.</p>
      ) : (
        <div className="space-y-3 text-sm text-slate-600">
          <p>Instale o FinDash para abrir direto da tela inicial, em janela própria, como um aplicativo.</p>
          {state === 'available' ? (
            <Button type="button" onClick={() => promptInstall().then((ok) => setDeclined(!ok))} className="inline-flex items-center gap-2">
              <Download size={16} aria-hidden /> Instalar o FinDash
            </Button>
          ) : (
            <ul className="list-disc space-y-1 pl-5">
              <li>iPhone e iPad (Safari): toque em Compartilhar e depois em “Adicionar à Tela de Início”.</li>
              <li>Android e computador (Chrome ou Edge): menu do navegador → “Instalar app”.</li>
            </ul>
          )}
          {declined && <p role="status">Instalação cancelada. Você pode instalar depois pelo menu do navegador.</p>}
        </div>
      )}
      <p className="mt-3 text-sm text-slate-500">
        Sem conexão, o app abre com os dados já carregados neste aparelho, e o que você registrar é enviado quando a internet voltar. Cotações e notícias precisam de conexão.
      </p>
    </Card>
  )
}
