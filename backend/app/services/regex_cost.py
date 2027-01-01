"""Quanto uma expressão regular pode custar, calculado sem executá-la.

O `re` do Python tenta um caminho de cada vez e volta atrás quando falha. Algumas formas de padrão
multiplicam esses caminhos, e uma única comparação ocupa o processo inteiro. Aqui se calcula um
teto para a quantidade de caminhos num texto de até `text_length` caracteres. O teto é
conservador: pode recusar um padrão que na prática seria rápido.

A árvore vem de `re._parser`, que é interno do Python. Só este módulo o usa, e o que ele não
conhece é recusado, então uma mudança numa versão nova falha para o lado seguro (e nos testes).
"""

import re
from re import _constants as ops
from re import _parser

_ONE_PATH = {ops.LITERAL, ops.NOT_LITERAL, ops.IN, ops.ANY, ops.AT}
_REPEATS = {ops.MAX_REPEAT, ops.MIN_REPEAT, ops.POSSESSIVE_REPEAT}


def max_paths(pattern: str, flags: int, text_length: int, limit: int) -> int:
    """Teto de caminhos de um `search`; passando de `limit`, devolve `limit + 1`.

    `pattern` precisa já ter compilado. Levanta `ValueError` para o que não dá para medir
    (referência a grupo, por exemplo).
    """
    tree = _parser.parse(pattern, flags | re.UNICODE)
    # O `search` tenta o padrão a partir de cada posição do texto.
    return min(_sequence(tree, text_length, limit) * text_length, limit + 1)


def _sequence(items, length: int, limit: int) -> int:
    paths, aside = 1, 0
    for op, value in items:
        if op in (ops.ASSERT, ops.ASSERT_NOT):  # (?=...), (?!...): roda e não devolve caminhos
            aside += paths * _sequence(value[1], length, limit)
        elif op is ops.ATOMIC_GROUP:
            aside += paths * _sequence(value, length, limit)
        else:
            paths *= _node(op, value, length, limit)
        if paths + aside > limit:
            return limit + 1
    return paths + aside


def _node(op, value, length: int, limit: int) -> int:
    if op in _ONE_PATH:
        return 1
    if op is ops.SUBPATTERN:
        return _sequence(value[3], length, limit)
    if op is ops.BRANCH:
        return min(sum(_sequence(branch, length, limit) for branch in value[1]), limit + 1)
    if op in _REPEATS:
        least, most, body = value
        return _repeat(least, max(least, min(most, length)), _sequence(body, length, limit), limit)
    raise ValueError("construção de regex que não dá para medir")


def _repeat(least: int, most: int, body: int, limit: int) -> int:
    if body == 1:  # corpo com um caminho só: a escolha é apenas quantas vezes repetir
        return min(most - least + 1, limit + 1)
    total, paths = 0, 1
    for count in range(most + 1):
        if count >= least:
            total += paths
        paths *= body
        if total > limit or paths > limit:
            return limit + 1
    return total
