# Reproduce release 0.1.14

The source snapshot is in `source/`. It contains the country parsers, documentation, tests, processed inputs and research ledgers used by this early release.

```bash
cd source
python scripts/generate_country_search_plan.py --all
python scripts/generate_machine_validation_audit.py --all
python scripts/generate_country_readmes.py --all
python scripts/migrate_address_provenance.py --all
python scripts/validate.py --all
python scripts/build_db.py --all
python scripts/export_release.py --db data/accelerators.sqlite --output outputs/release-2026-08-28
python -m unittest discover -s tests
```

The commands rebuild the date-labelled release in `source/outputs/`. Rebuilding may update database timestamps and generated documentation; compare `MANIFEST.csv` for release-file integrity rather than assuming byte-identical SQLite files across runtimes.
