# Kaggle publication checklist

This directory is generated for Kaggle publication and revision.

1. Review `README.md`, `SOURCE_REUSE_NOTICE.md` and every source-reuse constraint.
2. Confirm the target dataset identity and `ODbL-1.0` licence in `dataset-metadata.json`.
3. Confirm source-reuse terms. Do not publish before this review.
4. Create the dataset with the Kaggle CLI:

```bash
kaggle datasets create -p kaggle_dataset --public --dir-mode zip
```

5. Confirm that `notebooks/kaggle/world_particle_accelerators_map/kernel-metadata.json` attaches the created dataset.
6. Push the notebook:

```bash
kaggle kernels push -p notebooks/kaggle/world_particle_accelerators_map
```

The core analysis tables and SQLite file are duplicated at package root so they remain directly readable after directory archiving. `release/` and `source/` preserve the complete export and reproducible source snapshot. `dataset-cover-image.png` is a 1600 × 800 factual cover image; Kaggle uses it as metadata rather than a data table.

For later releases, rebuild the package, inspect `MANIFEST.csv`, then use `kaggle datasets version -p kaggle_dataset -m "Release vX.Y.Z" --dir-mode zip`.
