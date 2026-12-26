# Runs on every Render deployment
npm install

# DANGER: deletes the whole database and all its data. Never turn on for the live site
# npx sequelize-cli db:drop

# Turn on only to create a new, empty database
# npx sequelize-cli db:create

# Turn on if db/migrations has new files
# npx sequelize-cli db:migrate

# Turn on to add starting data, then turn off again or it will be added twice
# npx sequelize-cli db:seed --seed 20240707023040-gst_rates.js
