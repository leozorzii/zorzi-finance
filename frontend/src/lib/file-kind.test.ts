import { describe, expect, it } from 'vitest'
import { accountKindForCsv } from './file-kind'

describe('accountKindForCsv', () => {
  it('reconhece a fatura do cartão pelo cabeçalho', () => {
    expect(accountKindForCsv('date,title,amount\n2025-01-01,X,"1,00"')).toBe('credit_card')
  })

  it('reconhece o extrato da conta, com BOM e quebra de linha do Windows', () => {
    expect(accountKindForCsv('﻿Data,Valor,Identificador,Descrição\r\n01/11/2026,-9.00,a,b')).toBe('checking')
  })

  it('não chuta quando o cabeçalho é desconhecido', () => {
    expect(accountKindForCsv('a,b,c\n1,2,3')).toBeNull()
    expect(accountKindForCsv('')).toBeNull()
  })
})
