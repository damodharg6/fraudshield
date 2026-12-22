FROM eclipse-temurin:25-jdk-noble AS build
WORKDIR /build
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY payment-api/pom.xml payment-api/
# Download the packages first. Docker reuses this layer until a pom.xml changes.
RUN ./mvnw -B -q -pl payment-api -am dependency:go-offline
COPY payment-api/src payment-api/src
RUN ./mvnw -B -q -pl payment-api -am package -DskipTests

FROM eclipse-temurin:25-jre-noble
RUN useradd --system --no-create-home app
USER app
COPY --from=build /build/payment-api/target/payment-api.jar /app.jar
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60"
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app.jar"]
