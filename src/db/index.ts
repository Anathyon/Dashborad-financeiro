export type TransactionType = 'income' | 'expense'

export interface Transaction {
  id: string
  type: TransactionType
  description: string
  amount: number
  category: string
  /** ISO yyyy-MM-dd */
  date: string
}

export type AssetClass = 'stock' | 'fii' | 'fixed-income' | 'crypto' | 'other'

export interface Investment {
  id: string
  ticker: string
  assetClass: AssetClass
  quantity: number
  averagePrice: number
  purchaseDate: string
}
