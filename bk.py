p='tests/test_backup.py'
s=open(p,encoding='utf-8').read()
new='''def crashed_database(path: Path) -> list[tuple]:
    """Como depois de uma queda no meio de uma gravação: o `-journal` ainda precisa ser desfeito."""
    old_database()
    source = settings.database_url.removeprefix("sqlite:///")
    before = query(Path(source), "SELECT * FROM transactions ORDER BY id")
    with closing(sqlite3.connect(source)) as connection:
        connection.execute("PRAGMA cache_size=1")
        connection.execute("CREATE TABLE filler (x)")
        connection.commit()
        connection.executemany("INSERT INTO filler VALUES (?)", [("a" * 1000,)] * 200)
        connection.commit()
        connection.execute("UPDATE filler SET x = 'b' || x")
        connection.execute("UPDATE transactions SET description = 'pela metade'")
        files = {end: Path(source + end).read_bytes() for end in ("", "-journal")}
        connection.rollback()
    for end, content in files.items():
        path.with_name(path.name + end).write_bytes(content)
    return before


def test_create_recovers_a_database_left_with_a_journal(sandbox, tmp_path):
    before = crashed_database(sandbox)
    target = tmp_path / "copia.db"

    assert backup.main(["create", str(target)]) == 0

    assert query(target, "SELECT * FROM transactions ORDER BY id") == before


def test_restore_keeps_a_recoverable_copy_of_a_database_with_a_journal(sandbox, tmp_path):
    before = crashed_database(sandbox)
    other = tmp_path / "outro.db"
    copy_of_journal = sandbox.with_name(sandbox.name + "-journal").read_bytes()
    saved = sandbox.read_bytes()
    assert backup.main(["create", str(other)]) == 0
    sandbox.write_bytes(saved)  # o `create` desfez o journal: volta ao estado da queda
    sandbox.with_name(sandbox.name + "-journal").write_bytes(copy_of_journal)

    assert backup.main(["restore", str(other), "--yes"]) == 0

    safety = only_backup("antes-de-restaurar-*.db")
    assert query(safety, "PRAGMA integrity_check") == [("ok",)]
    assert query(safety, "SELECT * FROM transactions ORDER BY id") == before


def assert_refused('''
s=s.replace('def assert_refused(',new,1)
open(p,'w',encoding='utf-8',newline='\n').write(s)
