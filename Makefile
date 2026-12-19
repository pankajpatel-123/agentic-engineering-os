.PHONY: lint test
lint:
	npm run lint
	bash -n install.sh

test:
	npm test
